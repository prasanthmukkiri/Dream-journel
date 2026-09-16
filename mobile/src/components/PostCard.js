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

// A dream's mood → colour + emoji, so the feed reads emotionally at a glance.
// The mood text is free-form (AI-generated), so unmapped moods fall back to a
// deterministic colour (never grey) — keep this map in sync with DreamCard.jsx.
const MOODS = {
  surreal: { emoji: '🌀', color: '#c084fc' },
  strange: { emoji: '🌀', color: '#c084fc' },
  dreamy: { emoji: '💭', color: '#c084fc' },
  melancholic: { emoji: '🥀', color: '#8b9dc3' },
  wistful: { emoji: '🍂', color: '#8b9dc3' },
  bittersweet: { emoji: '🥲', color: '#b58bd6' },
  serenity: { emoji: '🕊️', color: '#5eead4' },
  serene: { emoji: '🕊️', color: '#5eead4' },
  peaceful: { emoji: '🕊️', color: '#5eead4' },
  calm: { emoji: '🌿', color: '#6ee7b7' },
  ethereal: { emoji: '🌌', color: '#93c5fd' },
  mysterious: { emoji: '🌫️', color: '#a78bfa' },
  contemplative: { emoji: '🤔', color: '#7dd3fc' },
  nostalgic: { emoji: '🍂', color: '#d6a06a' },
  euphoric: { emoji: '🤩', color: '#fbbf24' },
  enchanting: { emoji: '✨', color: '#f0abfc' },
  enchanted: { emoji: '✨', color: '#f0abfc' },
  whimsical: { emoji: '🎈', color: '#fca5a5' },
  wonder: { emoji: '🌠', color: '#67e8f9' },
  hopeful: { emoji: '🌅', color: '#fcd34d' },
  happy: { emoji: '😊', color: '#fbbf24' },
  joyful: { emoji: '😊', color: '#fbbf24' },
  exciting: { emoji: '⚡', color: '#f472b6' },
  adventurous: { emoji: '🧭', color: '#f59e0b' },
  romantic: { emoji: '💗', color: '#fb7185' },
  foreboding: { emoji: '🌑', color: '#94a3b8' },
  uneasy: { emoji: '😟', color: '#fb923c' },
  anxious: { emoji: '😰', color: '#fb923c' },
  turbulent: { emoji: '🌊', color: '#38bdf8' },
  scary: { emoji: '😱', color: '#f87171' },
  nightmare: { emoji: '💀', color: '#ef4444' },
  sad: { emoji: '🌧️', color: '#60a5fa' },
  lonely: { emoji: '🌑', color: '#818cf8' },
  lucid: { emoji: '✨', color: '#67e8f9' },
};
const MOOD_PALETTE = ['#a78bfa', '#f472b6', '#5eead4', '#fbbf24', '#60a5fa', '#fb7185', '#67e8f9', '#c084fc', '#f59e0b', '#34d399', '#f0abfc', '#93c5fd'];
const hashColor = (str) => {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return MOOD_PALETTE[h % MOOD_PALETTE.length];
};
const moodStyle = (m) => {
  const k = String(m || '').toLowerCase().trim();
  return MOODS[k] || { emoji: '🌙', color: hashColor(k) };
};
const hexA = (hex, a) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

// Symbols are the "cover art" of a text dream — give common ones an emoji so the
// chips read visually. Unknown symbols just show the word. (Sync with DreamCard.jsx.)
const SYMBOL_EMOJI = {
  ocean: '🌊', sea: '🌊', water: '🌊', wave: '🌊', river: '🏞️', lake: '🏞️', rain: '🌧️', storm: '⛈️',
  mirror: '🪞', glass: '🔷', city: '🏙️', village: '🏘️', house: '🏠', home: '🏠', room: '🚪', door: '🚪',
  hallway: '🚪', corridor: '🚪', road: '🛣️', street: '🛣️', path: '🛤️', bridge: '🌉', car: '🚗', train: '🚆',
  boat: '⛵', ship: '🚢', flight: '🛫', flying: '🛫', fly: '🛫', wings: '🪽', kite: '🪁', fall: '🕳️', falling: '🕳️',
  sky: '🌌', stars: '🌟', star: '🌟', moon: '🌙', sun: '☀️', light: '💡', dark: '🌑', shadow: '👤',
  fire: '🔥', blood: '🩸', death: '💀', dead: '💀', ghost: '👻', monster: '👹', snake: '🐍', dog: '🐕',
  cat: '🐈', bird: '🐦', fish: '🐟', horse: '🐎', forest: '🌲', tree: '🌳', woods: '🌲', mountain: '⛰️',
  cave: '🕳️', beach: '🏖️', island: '🏝️', clouds: '☁️', cloud: '☁️', chase: '🏃', running: '🏃', teeth: '🦷',
  baby: '👶', child: '🧒', food: '🍎', fight: '⚔️', fighting: '⚔️', war: '⚔️', key: '🗝️', clock: '⏰',
  time: '⏳', book: '📖', music: '🎵', phone: '📱', money: '💰', school: '🏫', hospital: '🏥', identity: '🎭',
  breath: '💨', heartbeat: '💓', heart: '❤️', eyes: '👁️', hand: '✋', maze: '🌀',
};
const symbolEmoji = (s) => {
  const k = String(s || '').toLowerCase().trim();
  if (SYMBOL_EMOJI[k]) return SYMBOL_EMOJI[k];
  for (const root of Object.keys(SYMBOL_EMOJI)) if (k.includes(root)) return SYMBOL_EMOJI[root];
  return '';
};

// `expanded` = full post (detail screen): no body clamp, taller media.
// `onAuthorPress(username)` opens the poster's profile (disabled for anonymous posts).
export default function PostCard({ post, onPress, onAuthorPress, onSymbolPress, expanded = false }) {
  const [saved, setSaved] = useState(!!post.is_saved);

  const mood = post.mood ? moodStyle(post.mood) : null;
  const accent = mood?.color || '#8b7fd0'; // drives the card's mood rail (falls back to soft violet)
  const symbols = Array.isArray(post.symbols) ? post.symbols.slice(0, 4) : [];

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
      const res = await Share.share({ message: `"${post.title}" — a dream on Hallune\n\n${(post.body || '').slice(0, 200)}` });
      // Only count a share the user actually completed (not a dismissed sheet).
      // Web's Share has no `action`, so treat a resolved call there as shared.
      if (res?.action === Share.sharedAction || (Platform.OS === 'web' && res !== undefined)) {
        recordShare(post.id).catch(() => {}); // fire-and-forget, never blocks UI
      }
    } catch (_) { /* user cancelled or share unavailable */ }
  };

  return (
    <TouchableOpacity style={[s.card, { borderLeftColor: accent, borderLeftWidth: 3 }]} activeOpacity={onPress ? 0.85 : 1} onPress={onPress} disabled={!onPress}>
      <View style={s.row}>
        {/* Vote column */}
        <View style={s.voteCol}>
          <VoteControl targetId={post.id} targetType="post" score={post.score} myVote={post.my_vote} layout="vertical" />
        </View>

        {/* Content */}
        <View style={s.content}>
          {/* Header: byline on the left, mood pill on the right */}
          <View style={s.headRow}>
            {/* The time is NOT inside the truncating run. It used to be the last
                span of one numberOfLines={1} Text, so a long username pushed it
                out and the card showed "d/Dreams · u/sameer_wanderer · …" with
                no time at all — the one part of the byline you actually need.
                Now the username truncates and the time always survives. */}
            <Text style={s.meta} numberOfLines={1}>
              <Text style={s.group}>d/{post.group || 'Dreams'}</Text>
              <Text style={s.metaDim}>  ·  </Text>
              <Text style={canOpenAuthor ? s.authorLink : s.metaDim} onPress={canOpenAuthor ? openAuthor : undefined} suppressHighlighting>
                u/{post.author}
              </Text>
            </Text>
            <Text style={s.metaTime} numberOfLines={1}>·  {timeAgo(post.created_at)}</Text>
            {mood ? (
              <View style={[s.mood, { backgroundColor: hexA(accent, 0.15), borderColor: hexA(accent, 0.42) }]}>
                <Text style={s.moodDot}>{mood.emoji}</Text>
                <Text style={[s.moodTxt, { color: accent }]} numberOfLines={1}>{post.mood}</Text>
              </View>
            ) : null}
          </View>

          <Text style={s.title}>{post.title}</Text>

          {post.body ? (
            <Text style={s.body} numberOfLines={expanded ? undefined : 6}>{post.body}</Text>
          ) : null}

          <MediaBlock post={post} height={expanded ? 260 : 190} onPress={onPress} />

          {/* Symbols — the "cover art" of a text dream: emoji-led, mood-tinted, tappable */}
          {symbols.length ? (
            <View style={s.meta2}>
              {symbols.map((sym) => {
                const em = symbolEmoji(sym);
                return (
                  <TouchableOpacity
                    key={sym}
                    style={[s.symbol, { backgroundColor: hexA(accent, 0.08), borderColor: hexA(accent, 0.28) }]}
                    activeOpacity={0.7}
                    onPress={onSymbolPress ? () => { haptics.select(); onSymbolPress(sym); } : undefined}
                    disabled={!onSymbolPress}
                  >
                    <Text style={s.symbolTxt}>{em ? `${em} ` : ''}{sym}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}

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
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  meta: { fontSize: 12, flex: 1 },
  group: { color: colors.accent, fontWeight: '800', fontSize: 12 },
  metaDim: { color: colors.subtitle, fontSize: 12 },
  // flexShrink: 0 is the point — the byline gives way, the timestamp never does.
  metaTime: { color: colors.subtitle, fontSize: 12, flexShrink: 0 },
  authorLink: { color: colors.accent, fontSize: 12, fontWeight: '700' },
  title: { color: colors.text, fontSize: 17, fontWeight: '800', lineHeight: 23 },
  // Dream body reads like a journal excerpt — serif, roomy, a touch bigger.
  // Mirrors web's .rc-preview serif stack (Iowan/Palatino/Georgia).
  body: { color: colors.textDim, fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }), fontSize: 15, lineHeight: 23, marginTop: 6 },
  actions: { flexDirection: 'row', gap: 18, marginTop: 13 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionTxt: { color: colors.subtitle, fontSize: 13, fontWeight: '600' },
  meta2: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7, marginTop: 12 },
  mood: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 3, paddingLeft: 7, paddingRight: 10, borderRadius: 999, borderWidth: 1, maxWidth: 150 },
  moodDot: { fontSize: 11 },
  moodTxt: { fontSize: 11.5, fontWeight: '800', textTransform: 'capitalize' },
  symbol: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 12 },
  symbolTxt: { color: colors.textDim, fontSize: 12.5, fontWeight: '700' },
});
