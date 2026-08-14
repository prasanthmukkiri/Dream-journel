import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import VoteControl from './VoteControl';
import { colors } from '../utils/theme';
import haptics from '../utils/haptics';

const timeAgo = (d) => {
  const s = Math.floor((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60); if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60); if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
};

const GUIDE = ['#7c3aed', '#ec4899', '#22d3ee', '#34d399', '#fbbf24'];
const AV = ['#7c3aed', '#ec4899', '#22d3ee', '#34d399', '#fbbf24', '#f97316', '#3b82f6', '#a855f7'];
const colorFor = (name) => AV[[...String(name || '?')].reduce((a, c) => a + c.charCodeAt(0), 0) % AV.length];

// Recursive threaded comment. `node` has .children (built by CommentThread).
// `opId` = the post author's id, so their comments get an "OP" badge.
// `onAuthorPress(username)` opens the commenter's profile (disabled for anonymous).
export default function CommentItem({ node, depth = 0, onReply, opId, onAuthorPress, onDelete, canDelete }) {
  const [collapsed, setCollapsed] = useState(false);
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const hasKids = node.children && node.children.length > 0;
  const namedAuthor = !node.is_anonymous && node.author && node.author !== 'Anonymous';
  const canOpenAuthor = !!onAuthorPress && namedAuthor;

  const sendReply = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    try { await onReply(t, node.id); setText(''); setReplying(false); }
    finally { setSending(false); }
  };

  return (
    <View style={[depth > 0 && { marginLeft: 10, borderLeftWidth: 1.5, borderLeftColor: GUIDE[depth % GUIDE.length] + '55', paddingLeft: 10 }]}>
      <View style={s.item}>
        <View style={s.head}>
          <TouchableOpacity style={s.authorBtn} activeOpacity={canOpenAuthor ? 0.6 : 1} disabled={!canOpenAuthor}
            onPress={() => { if (canOpenAuthor) { haptics.light(); onAuthorPress(node.author); } }}>
            {node.is_anonymous ? (
              <View style={[s.avatar, { backgroundColor: 'rgba(34,211,238,0.2)' }]}><Ionicons name="glasses" size={12} color="#67e8f9" /></View>
            ) : (
              <View style={[s.avatar, { backgroundColor: colorFor(node.author) + '40' }]}><Text style={[s.avatarTxt, { color: colorFor(node.author) }]}>{(node.author || '?')[0].toUpperCase()}</Text></View>
            )}
            <Text style={[s.author, canOpenAuthor && { color: colors.accent }]}>{node.is_anonymous ? 'Anonymous' : `u/${node.author}`}</Text>
          </TouchableOpacity>
          {opId && node.user_id === opId ? <View style={s.opBadge}><Text style={s.opTxt}>OP</Text></View> : null}
          <Text style={s.dot}>·</Text>
          <Text style={s.time}>{timeAgo(node.created_at)}</Text>
          {hasKids && (
            <TouchableOpacity onPress={() => { haptics.light(); setCollapsed((c) => !c); }} hitSlop={8} style={{ marginLeft: 'auto' }}>
              <Ionicons name={collapsed ? 'chevron-down' : 'chevron-up'} size={16} color={colors.subtitle} />
            </TouchableOpacity>
          )}
        </View>

        {collapsed ? (
          <Text style={s.collapsed}>{node.children.length} repl{node.children.length === 1 ? 'y' : 'ies'} hidden</Text>
        ) : (
          <>
            <Text style={s.body}>{node.body}</Text>
            <View style={s.actionsRow}>
              <VoteControl targetId={node.id} targetType="comment" score={node.score} myVote={node.my_vote} layout="horizontal" hideZero />
              <TouchableOpacity style={s.reply} onPress={() => { haptics.light(); setReplying((r) => !r); }} activeOpacity={0.7}>
                <Ionicons name="arrow-undo-outline" size={14} color={colors.subtitle} />
                <Text style={s.replyTxt}>Reply</Text>
              </TouchableOpacity>
              {canDelete && canDelete(node) ? (
                <TouchableOpacity style={s.reply} hitSlop={8} activeOpacity={0.7}
                  onPress={() => {
                    haptics.warning();
                    Alert.alert('Delete comment?', 'This cannot be undone. Replies to it are removed too.', [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Delete', style: 'destructive', onPress: () => onDelete(node.id) },
                    ]);
                  }}>
                  <Ionicons name="trash-outline" size={14} color="#f87171" />
                  <Text style={[s.replyTxt, { color: '#f87171' }]}>Delete</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </>
        )}

        {replying && !collapsed && (
          <View style={s.replyBox}>
            <TextInput style={s.replyInput} placeholder={`Reply to u/${node.author}…`} placeholderTextColor={colors.muted} value={text} onChangeText={setText} multiline autoFocus />
            <TouchableOpacity onPress={sendReply} disabled={!text.trim() || sending} style={[s.replySend, (!text.trim() || sending) && { opacity: 0.5 }]}>
              <Ionicons name="send" size={16} color="#fff" />
            </TouchableOpacity>
          </View>
        )}
      </View>

      {!collapsed && hasKids && node.children.map((ch) => (
        <CommentItem key={ch.id} node={ch} depth={depth + 1} onReply={onReply} opId={opId} onAuthorPress={onAuthorPress} onDelete={onDelete} canDelete={canDelete} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  item: { paddingVertical: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  authorBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  avatar: { width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(139,92,246,0.25)', alignItems: 'center', justifyContent: 'center' },
  avatarTxt: { color: '#c4b5fd', fontSize: 11, fontWeight: '800' },
  author: { color: colors.textDim, fontSize: 12, fontWeight: '700' },
  opBadge: { backgroundColor: 'rgba(34,211,238,0.18)', borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1 },
  opTxt: { color: colors.cyan, fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  dot: { color: colors.muted, fontSize: 12 },
  time: { color: colors.subtitle, fontSize: 12 },
  collapsed: { color: colors.muted, fontSize: 12, fontStyle: 'italic', marginTop: 4 },
  body: { color: colors.text, fontSize: 14, lineHeight: 20, marginTop: 5 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 8 },
  reply: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  replyTxt: { color: colors.subtitle, fontSize: 12, fontWeight: '700' },
  replyBox: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 10 },
  replyInput: { flex: 1, backgroundColor: colors.card, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, color: '#fff', borderWidth: 1, borderColor: colors.border, maxHeight: 90, fontSize: 14 },
  replySend: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#7c3aed', alignItems: 'center', justifyContent: 'center' },
});
