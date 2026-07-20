// ── Dream Calendar ───────────────────────────────────────────────────────────
// The profile journal as month boxes (mirrors the website):
//  • months WITH AI images → photo collage (1 full / 2 split / 3 hero / 4 grid)
//  • months WITHOUT images → "symbol sky": crescent moon, dream-stars and the
//    month's dream symbols floating as glowing serif words (bigger = dreamt more)
// Tap a month → drill into that month's dreams (JournalCard list).
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { Image as FastImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import JournalCard from './JournalCard';
import haptics from '../utils/haptics';

const W = Dimensions.get('window').width;
const CARD_W = (W - 14 * 2 - 12) / 2;

const hashOf = (s = '') => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
const WORD_SLOTS = [[14, 30], [40, 18], [20, 52], [58, 46], [26, 72], [56, 80]];
const WORD_SIZES = [13, 11.5, 10.5, 9.5];
const WORD_OPACITY = [0.95, 0.8, 0.68, 0.55];

const moodColor = (d) => {
  const m = `${d.mood || ''}`.toLowerCase();
  if (['scary', 'nightmare', 'fear', 'anx', 'dark'].some((k) => m.includes(k))) return '#ec4899';
  if (['happy', 'euphoric', 'joy', 'excit', 'peace', 'lucid'].some((k) => m.includes(k))) return '#22d3ee';
  return '#8b5cf6';
};

// Night sky with moon, stars and the month's symbols as floating words.
function Sky({ dreams }) {
  const stars = dreams.slice(0, 10).map((d) => {
    const h = hashOf(d.id);
    return { x: 14 + (h % 72), y: 22 + ((h >> 7) % 60), big: h % 3 === 0 };
  });
  const freq = new Map();
  dreams.forEach((d) => {
    [...(d.symbols || []), ...(d.themes || [])].forEach((w) => {
      const k = String(w).toLowerCase().trim();
      if (k && k.length <= 14) freq.set(k, (freq.get(k) || 0) + 1);
    });
  });
  const words = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);

  return (
    <LinearGradient colors={['#141031', '#0b0720', '#180d33']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.sky}>
      <View style={s.moon} />
      <View style={s.moonBite} />
      {stars.map((p, i) => (
        <View key={i} style={[s.star, { left: `${p.x}%`, top: `${p.y}%` }, p.big && s.starBig]} />
      ))}
      {words.map(([w], i) => {
        const [sx, sy] = WORD_SLOTS[i % WORD_SLOTS.length];
        const h = hashOf(w);
        const x = sx + (h % 9) - 4, y = sy + ((h >> 5) % 7) - 3;
        const rot = ((h >> 9) % 13) - 6;
        return (
          <Text key={w} numberOfLines={1}
            style={[s.word, { left: `${x}%`, top: `${y}%`, fontSize: WORD_SIZES[Math.min(i, 3)], opacity: WORD_OPACITY[Math.min(i, 3)], transform: [{ rotate: `${rot}deg` }] }]}>
            {w}
          </Text>
        );
      })}
    </LinearGradient>
  );
}

const Img = ({ d, style }) => <FastImage source={{ uri: d.thumb_url || d.image_url }} style={[{ flex: 1, margin: 1 }, style]} contentFit="cover" />;

// Photo collage — only image-backed dreams (1 full / 2 split / 3 hero / 4 grid).
function Collage({ imgs }) {
  if (imgs.length === 1) return <Img d={imgs[0]} />;
  if (imgs.length === 2) return <View style={s.row}>{imgs.map((d) => <Img key={d.id} d={d} />)}</View>;
  if (imgs.length === 3) return (
    <View style={{ flex: 1 }}>
      <Img d={imgs[0]} />
      <View style={s.row}><Img d={imgs[1]} /><Img d={imgs[2]} /></View>
    </View>
  );
  return (
    <View style={{ flex: 1 }}>
      <View style={s.row}><Img d={imgs[0]} /><Img d={imgs[1]} /></View>
      <View style={s.row}><Img d={imgs[2]} /><Img d={imgs[3]} /></View>
    </View>
  );
}

export default function DreamCalendar({ dreams, onPress, onDelete }) {
  const [openMonth, setOpenMonth] = useState(null);

  const byMonth = new Map();
  dreams.forEach((d) => {
    const dt = new Date(d.created_at);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    if (!byMonth.has(key)) byMonth.set(key, { key, date: new Date(dt.getFullYear(), dt.getMonth(), 1), dreams: [] });
    byMonth.get(key).dreams.push(d);
  });
  const months = [...byMonth.values()].sort((a, b) => b.date - a.date);
  const openGroup = openMonth && months.find((m) => m.key === openMonth);

  if (openGroup) {
    return (
      <View>
        <View style={s.drillHead}>
          <TouchableOpacity style={s.backBtn} onPress={() => { haptics.light(); setOpenMonth(null); }}>
            <Ionicons name="chevron-back" size={20} color="#fff" />
          </TouchableOpacity>
          <View>
            <Text style={s.drillTitle}>{openGroup.date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
            <Text style={s.drillSub}>{openGroup.dreams.length} {openGroup.dreams.length === 1 ? 'dream' : 'dreams'}</Text>
          </View>
        </View>
        <View style={{ paddingHorizontal: 14 }}>
          {openGroup.dreams.map((item) => (
            <JournalCard key={item.id} item={item} onPress={onPress} onDelete={onDelete} />
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={s.grid}>
      {months.map((m) => {
        const imgs = m.dreams.filter((d) => d.image_url).slice(0, 4);
        const counts = {};
        m.dreams.forEach((d) => { const c = moodColor(d); counts[c] = (counts[c] || 0) + 1; });
        const glow = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
        return (
          <TouchableOpacity key={m.key} style={s.card} activeOpacity={0.85} onPress={() => { haptics.select(); setOpenMonth(m.key); }}>
            <View style={[s.box, { shadowColor: glow, borderColor: glow + '44' }]}>
              {imgs.length ? <Collage imgs={imgs} /> : <Sky dreams={m.dreams} />}
              <View style={[s.count, { borderColor: glow + '88' }]}>
                <Text style={s.countTxt}>🌙 {m.dreams.length}</Text>
              </View>
            </View>
            <Text style={s.label}>{m.date.toLocaleDateString(undefined, { month: 'long' })}</Text>
            <Text style={s.year}>{m.date.getFullYear()}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 14 },
  card: { width: CARD_W, alignItems: 'center' },
  box: {
    width: '100%', aspectRatio: 1, borderRadius: 16, overflow: 'hidden', backgroundColor: '#15102a',
    borderWidth: 1, shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  row: { flex: 1, flexDirection: 'row' },
  count: {
    position: 'absolute', bottom: 6, left: 6, backgroundColor: 'rgba(7,3,18,0.8)',
    borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2,
  },
  countTxt: { color: '#fff', fontSize: 10, fontWeight: '800' },
  label: { color: '#fbfaff', fontSize: 13, fontWeight: '800', marginTop: 7 },
  year: { color: '#6c648c', fontSize: 10.5, fontWeight: '700', marginTop: 1 },

  sky: { flex: 1 },
  moon: {
    position: 'absolute', top: '11%', right: '12%', width: '22%', aspectRatio: 1, borderRadius: 999,
    backgroundColor: '#f6ecca', shadowColor: '#f6ecca', shadowOpacity: 0.5, shadowRadius: 8, elevation: 4,
  },
  moonBite: {
    position: 'absolute', top: '7%', right: '17%', width: '22%', aspectRatio: 1, borderRadius: 999,
    backgroundColor: '#0d0824',
  },
  star: { position: 'absolute', width: 3.5, height: 3.5, borderRadius: 2, backgroundColor: '#ece7ff', opacity: 0.8 },
  starBig: { width: 5, height: 5, borderRadius: 3, opacity: 1 },
  word: {
    position: 'absolute', color: '#e6ddff', fontStyle: 'italic', fontFamily: 'serif',
    textShadowColor: 'rgba(168,85,247,0.9)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 0 },
  },

  drillHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, marginBottom: 12 },
  backBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  drillTitle: { color: '#fbfaff', fontSize: 16, fontWeight: '900' },
  drillSub: { color: '#8b8499', fontSize: 12, marginTop: 1 },
});
