import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, ActivityIndicator,
  KeyboardAvoidingView, Platform, StatusBar, Alert, Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import PostCard from '../components/PostCard';
import CommentThread from '../components/CommentThread';
import { getPost, fetchComments, createComment, deleteDream, deleteComment, updateDream, getAiStatus } from '../services/api';
import { colors } from '../utils/theme';
import haptics from '../utils/haptics';
import { emitPostDeleted, emitPostUpdated } from '../utils/postEvents';

// Drop a comment and every reply beneath it, at any depth.
const withoutSubtree = (list, rootId) => {
  const doomed = new Set([rootId]);
  for (let grew = true; grew;) {
    grew = false;
    for (const c of list) {
      if (!doomed.has(c.id) && c.parent_comment_id && doomed.has(c.parent_comment_id)) {
        doomed.add(c.id);
        grew = true;
      }
    }
  }
  return list.filter((c) => !doomed.has(c.id));
};

export default function PostDetailScreen({ route, navigation }) {
  const { postId, post: initialPost } = route.params || {};
  const [post, setPost] = useState(initialPost || null);
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [anon, setAnon] = useState(false); // comment anonymously
  // Edit-dream sheet
  const [editing, setEditing] = useState(false);
  const [eTitle, setETitle] = useState('');
  const [eBody, setEBody] = useState('');
  const [regen, setRegen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [imgCost, setImgCost] = useState(null);
  const [me, setMe] = useState(null);
  const scrollRef = useRef(null);

  useEffect(() => { AsyncStorage.getItem('user').then((r) => r && setMe(JSON.parse(r))); }, []);

  const load = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([getPost(postId).catch(() => null), fetchComments(postId)]);
      if (p?.data?.post) setPost(p.data.post);
      setComments(c.data.comments || []);
    } catch (_) {} finally { setLoading(false); }
  }, [postId]);
  useEffect(() => { load(); }, [load]);

  // Optimistic add (top-level or reply). Used by the input bar and CommentThread.
  const addComment = useCallback(async (body, parentId = null, isAnon = false) => {
    const tmp = {
      id: 'tmp_' + Date.now(), parent_comment_id: parentId, user_id: isAnon ? null : me?.id,
      author: isAnon ? 'Anonymous' : (me?.username || 'you'), is_anonymous: isAnon,
      body, score: 0, my_vote: 0, created_at: new Date().toISOString(),
    };
    setComments((c) => [...c, tmp]);
    setPost((p) => (p ? { ...p, comment_count: (p.comment_count || 0) + 1 } : p));
    try {
      const { data } = await createComment(postId, body, parentId, isAnon);
      setComments((c) => c.map((x) => (x.id === tmp.id ? data.comment : x)));
    } catch (_) {
      setComments((c) => c.filter((x) => x.id !== tmp.id));
      setPost((p) => (p ? { ...p, comment_count: Math.max(0, (p.comment_count || 1) - 1) } : p));
    }
  }, [postId, me]);

  // Delete your own comment; the dream's owner can delete any on their dream.
  // Replies go with their parent, so they're dropped locally the same way.
  //
  // The whole subtree has to go, not just direct children: the server cascades
  // every descendant, and CommentThread's buildTree promotes any comment whose
  // parent is missing to a root — so leaving a grandchild behind would make it
  // reappear as a brand-new top-level comment.
  const canDeleteComment = useCallback(
    (c) => !!me && (c.user_id === me.id || post?.author_id === me.id),
    [me, post]
  );
  const removeComment = useCallback(async (commentId) => {
    const prev = comments;
    setComments((cs) => withoutSubtree(cs, commentId));
    try {
      const { data } = await deleteComment(commentId);
      setPost((p) => (p ? { ...p, comment_count: data.commentCount } : p));
      haptics.success();
    } catch (e) {
      setComments(prev); // put it back — the delete didn't happen
      Alert.alert('Could not delete', e.response?.data?.error || 'Please try again.');
    }
  }, [comments]);

  const submitTop = async () => {
    const t = input.trim();
    if (!t || sending) return;
    haptics.light();
    setInput(''); setSending(true);
    await addComment(t, null, anon);
    setSending(false);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
  };

  // This post is mine → allow delete. (author_id is null on anonymous posts.)
  const isOwner = !!me && !!post && (post.author_id === me.id || (!!post.author && post.author === me.username));
  const confirmDelete = () => {
    haptics.medium();
    Alert.alert('Delete post', 'Permanently delete this dream and its images?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          try {
            await deleteDream(postId);
            emitPostDeleted(postId);
            // Go back if there's somewhere to go; otherwise land on the feed.
            if (navigation.canGoBack()) navigation.goBack();
            else navigation.navigate('MainTabs', { screen: 'Feed' });
          } catch (_) { Alert.alert('Error', 'Could not delete. Please try again.'); }
        },
      },
    ]);
  };

  // Edit your own dream: title + description, and optionally a fresh AI visual
  // (charged exactly like a generation in the composer).
  const startEdit = () => {
    haptics.light();
    setETitle(post?.title || ''); setEBody(post?.body || '');
    setRegen(false); setEditing(true);
    getAiStatus().then(({ data }) => setImgCost(data?.image ?? null)).catch(() => {});
  };
  const saveEdit = async () => {
    const t = eTitle.trim();
    if (!t) { Alert.alert('Add a title', 'Your dream needs a title.'); return; }
    setSaving(true);
    try {
      const { data } = await updateDream(postId, { title: t, body: eBody.trim(), regenerateImage: regen });
      setPost((p) => (p ? { ...p, title: data.dream.title, body: data.dream.body, image_url: data.dream.image_url } : p));
      // Feed / profile / saved cache their own copy — push the edit to them.
      emitPostUpdated({ id: postId, title: data.dream.title, body: data.dream.body, image_url: data.dream.image_url });
      setEditing(false); haptics.success();
    } catch (e) {
      const msg = e.response?.status === 402
        ? 'Not enough coins to regenerate the visual.'
        : (e.response?.data?.error || 'Could not save your changes.');
      Alert.alert('Could not save', msg);
    } finally { setSaving(false); }
  };

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" />
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.iconBtn}><Ionicons name="arrow-back" size={24} color="#fff" /></TouchableOpacity>
        {/* The dream, not its comment count. "0 comments" as the title of a
            screen you opened to read a dream says nothing about what you are
            looking at, and leads with the emptiest fact on the page. The count
            still appears above the comment list itself. */}
        <Text style={s.headerTitle} numberOfLines={1}>{post?.title || 'Dream'}</Text>
        {isOwner ? (
          <View style={{ flexDirection: 'row' }}>
            <TouchableOpacity onPress={startEdit} style={s.iconBtn} activeOpacity={0.8}>
              <Ionicons name="create-outline" size={22} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity onPress={confirmDelete} style={s.iconBtn} activeOpacity={0.8}>
              <Ionicons name="trash-outline" size={22} color="#f87171" />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      {/* Edit dream */}
      <Modal visible={editing} animationType="slide" transparent onRequestClose={() => setEditing(false)}>
        <View style={s.editWrap}>
          <View style={s.editCard}>
            <Text style={s.editTitle}>Edit dream</Text>
            <Text style={s.editLabel}>Title</Text>
            <TextInput style={s.editInput} value={eTitle} onChangeText={setETitle} maxLength={100}
              placeholder="Give your dream a title…" placeholderTextColor={colors.muted} />
            <Text style={s.editLabel}>Your dream</Text>
            <TextInput style={[s.editInput, s.editArea]} value={eBody} onChangeText={setEBody} multiline
              maxLength={10000} placeholder="Describe your dream…" placeholderTextColor={colors.muted} />

            <TouchableOpacity style={[s.regenRow, regen && s.regenRowOn]} activeOpacity={0.8}
              onPress={() => { haptics.light(); setRegen((v) => !v); }}>
              <Ionicons name={regen ? 'checkbox' : 'square-outline'} size={20} color={regen ? '#a855f7' : colors.subtitle} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={s.regenTitle}>Generate a new AI visual</Text>
                {/* Billed exactly like a composer generation, free daily
                    allowance included — so say which one applies. */}
                <Text style={s.regenSub}>
                  {!imgCost ? 'Costs the same as generating a new dream'
                    : imgCost.freeRemaining > 0 ? `Free today · ${imgCost.freeRemaining} left`
                    : `Costs ${imgCost.cost} coins`}
                </Text>
              </View>
            </TouchableOpacity>
            {regen ? <Text style={s.regenNote}>Your current visual will be replaced. If it fails, your coins are refunded.</Text> : null}

            <View style={s.editActions}>
              <TouchableOpacity style={s.editCancel} onPress={() => setEditing(false)} disabled={saving} activeOpacity={0.8}>
                <Text style={s.editCancelTxt}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.editSave, saving && { opacity: 0.6 }]} onPress={saveEdit} disabled={saving} activeOpacity={0.85}>
                {saving ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={s.editSaveTxt}>{regen ? 'Save & regenerate' : 'Save changes'}</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}>
        {loading && !post ? (
          <View style={s.center}><ActivityIndicator color="#a855f7" /></View>
        ) : (
          <ScrollView ref={scrollRef} contentContainerStyle={{ paddingBottom: 20 }} keyboardShouldPersistTaps="handled">
            {post && <PostCard post={post} expanded onAuthorPress={(u) => navigation.navigate('UserProfile', { username: u })} />}
            <View style={s.commentsHead}><Text style={s.commentsTitle}>Comments</Text></View>
            {loading ? <ActivityIndicator color="#a855f7" style={{ marginTop: 20 }} /> : (
              <CommentThread comments={comments} onReply={addComment} opId={post?.author_id}
                onAuthorPress={(u) => navigation.navigate('UserProfile', { username: u })}
                onDelete={removeComment} canDelete={canDeleteComment} />
            )}
          </ScrollView>
        )}

        {/* Add a comment */}
        <View style={s.composer}>
          <TouchableOpacity style={[s.anonToggle, anon && s.anonToggleOn]} onPress={() => { haptics.select(); setAnon((a) => !a); }} activeOpacity={0.8}>
            <Ionicons name={anon ? 'glasses' : 'glasses-outline'} size={14} color={anon ? '#22d3ee' : colors.muted} />
            <Text style={[s.anonTxt, anon && { color: '#22d3ee' }]}>{anon ? 'Posting anonymously' : 'Comment anonymously'}</Text>
            {anon && <Ionicons name="checkmark" size={13} color="#22d3ee" />}
          </TouchableOpacity>
          <View style={s.inputBar}>
            <View style={[s.meAvatar, anon && { backgroundColor: 'rgba(34,211,238,0.25)' }]}>
              {anon ? <Ionicons name="glasses" size={15} color="#67e8f9" /> : <Text style={s.meAvatarTxt}>{(me?.username || '?')[0].toUpperCase()}</Text>}
            </View>
            <TextInput style={s.input} placeholder={anon ? 'Add an anonymous comment…' : 'Add a comment…'} placeholderTextColor={colors.muted} value={input} onChangeText={setInput} multiline />
            <TouchableOpacity style={[s.sendBtn, (!input.trim() || sending) && { opacity: 0.5 }]} onPress={submitTop} disabled={!input.trim() || sending}>
              {sending ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="send" size={18} color="#fff" />}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 44 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  iconBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#fff', fontSize: 15, fontWeight: '800' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  editWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  editCard: { backgroundColor: colors.background, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: 30, borderTopWidth: 1, borderColor: colors.border },
  editTitle: { color: '#fff', fontSize: 19, fontWeight: '800', marginBottom: 12 },
  editLabel: { color: colors.subtitle, fontSize: 12, fontWeight: '800', letterSpacing: 0.6, marginTop: 12, marginBottom: 6 },
  editInput: { backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, color: '#fff', paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  editArea: { minHeight: 96, maxHeight: 180, textAlignVertical: 'top' },
  regenRow: { flexDirection: 'row', alignItems: 'center', marginTop: 16, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  regenRowOn: { borderColor: '#a855f7' },
  regenTitle: { color: '#fff', fontSize: 14, fontWeight: '700' },
  regenSub: { color: colors.subtitle, fontSize: 12, marginTop: 2 },
  regenNote: { color: colors.muted, fontSize: 12, marginTop: 8, lineHeight: 17 },
  editActions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  editCancel: { flex: 1, height: 46, borderRadius: 14, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  editCancelTxt: { color: colors.textDim, fontSize: 15, fontWeight: '700' },
  editSave: { flex: 2, height: 46, borderRadius: 14, backgroundColor: '#7c3aed', alignItems: 'center', justifyContent: 'center' },
  editSaveTxt: { color: '#fff', fontSize: 15, fontWeight: '800' },
  commentsHead: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 2 },
  commentsTitle: { color: '#fff', fontSize: 15, fontWeight: '800' },
  composer: { borderTopWidth: 1, borderTopColor: colors.hairline, backgroundColor: colors.background },
  anonToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginLeft: 12, marginTop: 8, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  anonToggleOn: { backgroundColor: 'rgba(34,211,238,0.14)', borderColor: 'rgba(34,211,238,0.5)' },
  anonTxt: { color: colors.muted, fontSize: 11.5, fontWeight: '700' },
  inputBar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingTop: 8, paddingBottom: Platform.OS === 'ios' ? 26 : 12, backgroundColor: colors.background },
  meAvatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(139,92,246,0.3)', alignItems: 'center', justifyContent: 'center' },
  meAvatarTxt: { color: '#c4b5fd', fontSize: 13, fontWeight: '800' },
  input: { flex: 1, backgroundColor: colors.card, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 11, color: '#fff', borderWidth: 1, borderColor: colors.border, maxHeight: 110, fontSize: 15 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#7c3aed', alignItems: 'center', justifyContent: 'center' },
});
