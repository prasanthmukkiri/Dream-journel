import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Share, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import VoteControl from './VoteControl';
import MediaBlock from './MediaBlock';
import { colors } from '../utils/theme';
import haptics from '../utils/haptics';
import { recordShare, toggleSave } from '../services/api';

const timeAgo = (d) => {
  const s = Math.floor((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60); if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60); if (h < 24) return `${h}h`;
  const days = Math.floor(h / 24); if (days < 7) return `${days}d`;
  const w = Math.floor(days / 7); if (w < 5) return `${w}w`;
  return `${Math.floor(days / 30)}mo`;
};

// `expanded` = full post (detail screen): no body clamp, taller media.
// `onAuthorPress(username)` opens the poster's profile (disabled for anonymous posts).
export default function PostCard({ post, onPress, onAuthorPress, expanded = false }) {
  const [saved, setSaved] = useState(!!post.is_saved);

  // Persist bookmark server-side, optimistically (revert on failure).
  const onToggleSave = async () => {
    haptics.light();
    const next = !saved;
    setSaved(next);
    try {
      const { data } = await toggleSave(post.id);
      if (typeof data?.saved === 'boolean') setSaved(data.saved);
    } catch (_) { setSaved(!next); } // revert on error
  };

  const namedAuthor = !post.is_anonymous && post.author && post.author !== 'Anonymous';
  const canOpenAuthor = !!onAuthorPress && namedAuthor;
  const openAuthor = () => { if (canOpenAuthor) { haptics.light(); onAuthorPress(post.author); } };

  const onShare = async () => {
    haptics.light();
    try {
      const res = await Share.share({ message: `"${post.title}" — a dream on ECHO\n\n${(post.body || '').slice(0, 200)}` });
      // Only count a share the user actually completed (not a dismissed sheet).
      // Web's Share has no `action`, so treat a resolved call there as shared.
      if (res?.action === Share.sharedAction || (Platform.OS === 'web' && res !== undefined)) {
        recordShare(post.id).catch(() => {}); // fire-and-forget, never blocks UI
      }
    } catch (_) { /* user cancelled or share unavailable */ }
  };

  return (
    <TouchableOpacity style={s.card} activeOpacity={onPress ? 0.85 : 1} onPress={onPress} disabled={!onPress}>
      <View style={s.row}>
        {/* Vote column */}
        <View style={s.voteCol}>
          <VoteControl targetId={post.id} targetType="post" score={post.score} myVote={post.my_vote} layout="vertical" />
        </View>

        {/* Content */}
        <View style={s.content}>
          <Text style={s.meta} numberOfLines={1}>
            <Text style={s.group}>d/{post.group || 'Dreams'}</Text>
            <Text style={s.metaDim}>  ·  </Text>
            <Text style={canOpenAuthor ? s.authorLink : s.metaDim} onPress={canOpenAuthor ? openAuthor : undefined} suppressHighlighting>
              u/{post.author}
            </Text>
            <Text style={s.metaDim}>  ·  {timeAgo(post.created_at)}</Text>
          </Text>

          <Text style={s.title}>{post.title}</Text>

          {post.body ? (
            <Text style={s.body} numberOfLines={expanded ? undefined : 3}>{post.body}</Text>
          ) : null}

          <MediaBlock post={post} height={expanded ? 260 : 190} onPress={onPress} />

          {/* Action row */}
          <View style={s.actions}>
            <TouchableOpacity style={s.action} onPress={onPress} activeOpacity={0.7}>
              <Ionicons name="chatbubble-outline" size={16} color={colors.subtitle} />
              <Text style={s.actionTxt}>{post.comment_count || 0}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.action} onPress={onShare} activeOpacity={0.7}>
              <Ionicons name="arrow-redo-outline" size={16} color={colors.subtitle} />
              <Text style={s.actionTxt}>Share</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.action} onPress={onToggleSave} activeOpacity={0.7}>
              <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={16} color={saved ? colors.gold : colors.subtitle} />
              <Text style={[s.actionTxt, saved && { color: colors.gold }]}>{saved ? 'Saved' : 'Save'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, marginHorizontal: 12, marginBottom: 10, overflow: 'hidden' },
  row: { flexDirection: 'row' },
  voteCol: { width: 44, alignItems: 'center', paddingTop: 14, backgroundColor: 'rgba(255,255,255,0.02)' },
  content: { flex: 1, padding: 12, paddingLeft: 8 },
  meta: { fontSize: 12, marginBottom: 5 },
  group: { color: colors.accent, fontWeight: '800', fontSize: 12 },
  metaDim: { color: colors.subtitle, fontSize: 12 },
  authorLink: { color: colors.accent, fontSize: 12, fontWeight: '700' },
  title: { color: colors.text, fontSize: 17, fontWeight: '800', lineHeight: 23 },
  body: { color: colors.textDim, fontSize: 14, lineHeight: 20, marginTop: 6 },
  actions: { flexDirection: 'row', gap: 18, marginTop: 12 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionTxt: { color: colors.subtitle, fontSize: 13, fontWeight: '600' },
});
