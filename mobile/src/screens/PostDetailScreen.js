import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, ActivityIndicator,
  KeyboardAvoidingView, Platform, StatusBar, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import PostCard from '../components/PostCard';
import CommentThread from '../components/CommentThread';
import { getPost, fetchComments, createComment, deleteDream } from '../services/api';
import { colors } from '../utils/theme';
import haptics from '../utils/haptics';
import { emitPostDeleted } from '../utils/postEvents';

export default function PostDetailScreen({ route, navigation }) {
  const { postId, post: initialPost } = route.params || {};
  const [post, setPost] = useState(initialPost || null);
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [anon, setAnon] = useState(false); // comment anonymously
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

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" />
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.iconBtn}><Ionicons name="arrow-back" size={24} color="#fff" /></TouchableOpacity>
        <Text style={s.headerTitle} numberOfLines={1}>{post?.comment_count || 0} comments</Text>
        {isOwner ? (
          <TouchableOpacity onPress={confirmDelete} style={s.iconBtn} activeOpacity={0.8}>
            <Ionicons name="trash-outline" size={22} color="#f87171" />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}>
        {loading && !post ? (
          <View style={s.center}><ActivityIndicator color="#a855f7" /></View>
        ) : (
          <ScrollView ref={scrollRef} contentContainerStyle={{ paddingBottom: 20 }} keyboardShouldPersistTaps="handled">
            {post && <PostCard post={post} expanded onAuthorPress={(u) => navigation.navigate('UserProfile', { username: u })} />}
            <View style={s.commentsHead}><Text style={s.commentsTitle}>Comments</Text></View>
            {loading ? <ActivityIndicator color="#a855f7" style={{ marginTop: 20 }} /> : (
              <CommentThread comments={comments} onReply={addComment} opId={post?.author_id} onAuthorPress={(u) => navigation.navigate('UserProfile', { username: u })} />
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
