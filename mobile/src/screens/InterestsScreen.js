import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Stars from '../components/Stars';
import { colors } from '../utils/theme';
import haptics from '../utils/haptics';
import { saveOnboarding } from '../services/api';

// Kept in sync with web (Onboarding.jsx). Each tile maps to real dream
// symbols/themes so the cold-start ranker's interest↔dream overlap fires.
const INTERESTS = [
  { key: 'water', emoji: '🌊', label: 'Water & Oceans', slugs: ['water', 'ocean', 'river', 'sea', 'lake', 'rain'] },
  { key: 'flight', emoji: '🕊️', label: 'Flying & Freedom', slugs: ['flight', 'flying', 'freedom', 'sky'] },
  { key: 'falling', emoji: '🕳️', label: 'Falling', slugs: ['falling', 'fall'] },
  { key: 'cities', emoji: '🏙️', label: 'Cities & Places', slugs: ['city', 'temple', 'streets'] },
  { key: 'cosmos', emoji: '🌌', label: 'Cosmos & Stars', slugs: ['stars', 'clouds', 'light', 'transcendence'] },
  { key: 'identity', emoji: '🪞', label: 'Mirrors & Identity', slugs: ['mirror', 'reflection', 'identity', 'self-discovery'] },
  { key: 'mystery', emoji: '🔮', label: 'Mystery', slugs: ['mystery', 'shadow', 'guidance'] },
  { key: 'love', emoji: '💗', label: 'Love & Connection', slugs: ['connection', 'family', 'reunion'] },
  { key: 'surreal', emoji: '🌀', label: 'Surreal & Transformation', slugs: ['transformation', 'surreal'] },
  { key: 'memory', emoji: '🧠', label: 'Memory & Nostalgia', slugs: ['memory', 'nostalgia', 'reflection'] },
  { key: 'nature', emoji: '🌿', label: 'Nature', slugs: ['nature', 'forest', 'mountain', 'river'] },
  { key: 'fear', emoji: '😱', label: 'Nightmares & Fear', slugs: ['facing fears', 'shadow', 'chase', 'nightmare'] },
  { key: 'spiritual', emoji: '✨', label: 'Lucid & Spiritual', slugs: ['spirituality', 'transcendence', 'guidance', 'lucid'] },
  { key: 'adventure', emoji: '🧭', label: 'Adventure', slugs: ['exploration', 'adventure', 'journey'] },
  { key: 'peace', emoji: '🌙', label: 'Peace & Serenity', slugs: ['light', 'calm', 'serenity'] },
  { key: 'growth', emoji: '🎭', label: 'Growth & Self', slugs: ['self-discovery', 'personal growth', 'vulnerability', 'identity'] },
];

export default function InterestsScreen({ navigation }) {
  const [picked, setPicked] = useState(() => new Set());
  const [saving, setSaving] = useState(false);

  const toggle = (key) => {
    haptics.select();
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const finish = async (skip = false) => {
    if (saving) return;
    setSaving(true);
    const slugs = skip ? [] : [...new Set(
      INTERESTS.filter((i) => picked.has(i.key)).flatMap((i) => i.slugs)
    )];
    try { await saveOnboarding(slugs); } catch (_) { /* non-fatal — never block entry */ }
    navigation.replace('MainTabs');
  };

  const count = picked.size;

  return (
    <View style={s.container}>
      <Stars />
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <Text style={s.kicker}>✨ PERSONALIZE YOUR FEED</Text>
        <Text style={s.title}>What do you dream about?</Text>
        <Text style={s.sub}>Pick a few that pull at you — your feed will lean toward dreams that resonate. You can change these later.</Text>

        <View style={s.grid}>
          {INTERESTS.map((i) => {
            const on = picked.has(i.key);
            return (
              <TouchableOpacity key={i.key} style={[s.tile, on && s.tileOn]} activeOpacity={0.85} onPress={() => toggle(i.key)}>
                {on ? <View style={s.check}><Text style={s.checkTxt}>✓</Text></View> : null}
                <Text style={s.emoji}>{i.emoji}</Text>
                <Text style={[s.label, on && s.labelOn]}>{i.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      <View style={s.footer}>
        <TouchableOpacity activeOpacity={0.9} onPress={() => finish(false)} disabled={saving} style={s.cta}>
          <LinearGradient colors={['#a855f7', '#ec4899']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.ctaGrad}>
            {saving
              ? <ActivityIndicator color="#fff" />
              : <Text style={s.ctaTxt}>{count ? `Continue with ${count} ${count === 1 ? 'interest' : 'interests'}` : 'Continue'}</Text>}
          </LinearGradient>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => finish(true)} disabled={saving} style={s.skip}>
          <Text style={s.skipTxt}>Skip for now</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingHorizontal: 18, paddingTop: 64, paddingBottom: 20 },
  kicker: { color: colors.accent, fontSize: 12, fontWeight: '800', letterSpacing: 1.4, textAlign: 'center', marginBottom: 10 },
  title: { color: colors.text, fontSize: 27, fontWeight: '900', textAlign: 'center', marginBottom: 8, lineHeight: 33 },
  sub: { color: colors.subtitle, fontSize: 14, textAlign: 'center', lineHeight: 20, marginBottom: 22, paddingHorizontal: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  tile: {
    width: '48%', alignItems: 'center', paddingVertical: 18, paddingHorizontal: 10, marginBottom: 11,
    borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  tileOn: { backgroundColor: 'rgba(139,92,246,0.18)', borderColor: 'rgba(139,92,246,0.75)' },
  emoji: { fontSize: 28, marginBottom: 7 },
  label: { color: colors.textDim, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  labelOn: { color: '#fff' },
  check: {
    position: 'absolute', top: 8, right: 8, width: 20, height: 20, borderRadius: 10,
    backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center',
  },
  checkTxt: { color: '#1a0f33', fontSize: 12, fontWeight: '900' },
  footer: { paddingHorizontal: 18, paddingBottom: 34, paddingTop: 6 },
  cta: { borderRadius: 30, overflow: 'hidden' },
  ctaGrad: { paddingVertical: 16, alignItems: 'center', justifyContent: 'center', borderRadius: 30 },
  ctaTxt: { color: '#fff', fontSize: 16, fontWeight: '800' },
  skip: { alignItems: 'center', paddingVertical: 14 },
  skipTxt: { color: colors.subtitle, fontSize: 14, fontWeight: '600' },
});
