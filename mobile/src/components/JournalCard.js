// A full journal entry card (cover + visibility badge + title + story preview +
// stats). Shared by the own-profile journal and other users' profiles so both
// look identical. Pass `onDelete` only where deletion is allowed (own posts);
// without it, long-press delete is disabled.
import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Image as FastImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import haptics from '../utils/haptics';

const DREAM_GRADS = [
  ['#a855f7', '#6d28d9', '#160627'], ['#ec4899', '#9d174d', '#240a1c'],
  ['#06b6d4', '#0e7490', '#06121a'], ['#6366f1', '#4338ca', '#0c0a22'],
  ['#f59e0b', '#b45309', '#170f04'], ['#10b981', '#047857', '#04130d'],
  ['#f43f5e', '#9f1239', '#1c0710'], ['#3b82f6', '#1e40af', '#070f22'],
];
const DREAM_MOTIFS = ['moon', 'sparkles', 'planet', 'star', 'cloudy-night', 'telescope', 'rocket', 'flash', 'eye', 'flame'];
const hashOf = (s = '') => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
const dreamStyle = (id = '') => {
  const h = hashOf(id);
  return { grad: DREAM_GRADS[h % DREAM_GRADS.length], motif: DREAM_MOTIFS[(h >> 3) % DREAM_MOTIFS.length], rot: ((h >> 5) % 40) - 20 };
};
export const timeAgo = (d) => {
  if (!d) return '';
  const s = Math.floor((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60); if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60); if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24); if (days < 7) return `${days}d ago`;
  return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

export default function JournalCard({ item, onPress, onDelete }) {
  const [confirm, setConfirm] = useState(false);
  const isText = !item.image_url;
  const ds = isText ? dreamStyle(item.id) : null;
  const story = (item.transcript || '').trim();
  return (
    <TouchableOpacity
      style={g.card}
      activeOpacity={0.9}
      onPress={() => { if (confirm) { setConfirm(false); } else { haptics.light(); onPress(item); } }}
      onLongPress={onDelete ? () => { haptics.medium(); setConfirm(true); } : undefined}
      delayLongPress={350}
    >
      {/* Cover */}
      <View style={g.cover}>
        {isText ? (
          <>
            <LinearGradient colors={ds.grad} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
            <Ionicons name={ds.motif} size={52} color="rgba(255,255,255,0.22)" style={{ transform: [{ rotate: `${ds.rot}deg` }] }} />
          </>
        ) : (
          <FastImage source={{ uri: item.thumb_url || item.image_url }} style={StyleSheet.absoluteFill} contentFit="cover" />
        )}
        {item.video_url ? (
          <View style={g.play}><Ionicons name="play" size={13} color="#fff" /></View>
        ) : null}
      </View>

      {/* Content */}
      <View style={g.body}>
        <View style={g.topRow}>
          {item.is_anonymous ? (
            <View style={[g.vis, { backgroundColor: 'rgba(34,211,238,0.16)' }]}>
              <Ionicons name="glasses" size={10} color="#67e8f9" />
              <Text style={[g.visTxt, { color: '#67e8f9' }]}>Anonymous</Text>
            </View>
          ) : (
            <View style={[g.vis, item.is_public ? g.visPub : g.visPriv]}>
              <Ionicons name={item.is_public ? 'earth' : 'lock-closed'} size={9} color={item.is_public ? '#93c5fd' : '#fbbf24'} />
              <Text style={[g.visTxt, { color: item.is_public ? '#93c5fd' : '#fbbf24' }]}>{item.is_public ? 'Public' : 'Private'}</Text>
            </View>
          )}
          <Text style={g.date}>{timeAgo(item.created_at)}</Text>
        </View>
        <Text style={g.title} numberOfLines={1}>{item.title || 'Untitled dream'}</Text>
        {story ? <Text style={g.preview} numberOfLines={2}>{story}</Text> : null}
        <View style={g.meta}>
          <Ionicons name="arrow-up" size={13} color="#fbbf24" />
          <Text style={g.metaTxt}>{item.score || 0}</Text>
          <Ionicons name="chatbubble" size={11} color="#a78bfa" style={{ marginLeft: 14 }} />
          <Text style={g.metaTxt}>{item.comment_count || 0}</Text>
          {item.video_url ? <><Ionicons name="film" size={11} color="#22d3ee" style={{ marginLeft: 14 }} /><Text style={g.metaTxt}>clip</Text></> : null}
        </View>
      </View>

      {confirm && onDelete && (
        <TouchableOpacity style={g.del} onPress={() => { setConfirm(false); onDelete(item.id); }}>
          <Ionicons name="trash" size={20} color="#fff" /><Text style={g.delTxt}>Delete</Text>
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  );
}

const g = StyleSheet.create({
  card: { flexDirection: 'row', backgroundColor: '#171130', borderRadius: 16, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)', overflow: 'hidden' },
  cover: { width: 88, height: 88, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#15102a' },
  play: { position: 'absolute', width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, marginLeft: 12, justifyContent: 'center' },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  vis: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 20 },
  visPub: { backgroundColor: 'rgba(59,130,246,0.16)' },
  visPriv: { backgroundColor: 'rgba(251,191,36,0.14)' },
  visTxt: { fontSize: 9, fontWeight: '800' },
  date: { color: '#6b6486', fontSize: 11, fontWeight: '600' },
  title: { color: '#fff', fontSize: 15.5, fontWeight: '800', marginBottom: 3 },
  preview: { color: '#9b93b5', fontSize: 12.5, lineHeight: 17, marginBottom: 7 },
  meta: { flexDirection: 'row', alignItems: 'center' },
  metaTxt: { color: '#d4cde6', fontSize: 12, fontWeight: '700', marginLeft: 3 },
  del: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(180,0,0,0.84)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 16 },
  delTxt: { color: '#fff', fontSize: 13, fontWeight: '800' },
});
