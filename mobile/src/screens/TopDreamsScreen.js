import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, StatusBar, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import PostCard from '../components/PostCard';
import ErrorRetry from '../components/ErrorRetry';
import { colors } from '../utils/theme';
import haptics from '../utils/haptics';
import { fetchTopPeriods, fetchTopDreams } from '../services/api';

const RANK_COLORS = ['#fbbf24', '#cbd5e1', '#d8a06a'];
const rankColor = (rank) => RANK_COLORS[rank - 1] || colors.accent;

// Browse every 2-month "Top Dreams" period. Pick a period chip → its frozen
// Top 5 + AI editorial + per-dream blurbs.
export default function TopDreamsScreen({ navigation }) {
  const [periods, setPeriods] = useState(null);
  const [activeKey, setActiveKey] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const loadPeriods = useCallback(async () => {
    setError(false);
    try {
      const { data } = await fetchTopPeriods();
      const list = (data.periods || []).filter((p) => p.entry_count > 0);
      setPeriods(list);
      if (list.length) setActiveKey((k) => k || list[0].key);
      else setLoading(false);
    } catch (_) { setError(true); setLoading(false); }
  }, []);
  useEffect(() => { loadPeriods(); }, [loadPeriods]);

  useEffect(() => {
    if (!activeKey) return;
    let cancelled = false;
    setLoading(true);
    fetchTopDreams(activeKey)
      .then(({ data }) => { if (!cancelled) setData(data); })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [activeKey]);

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <LinearGradient colors={['#15032b', 'transparent']} style={s.header}>
        <View style={s.headerRow}>
          <TouchableOpacity onPress={() => { haptics.light(); navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs'); }} style={s.backBtn} activeOpacity={0.8}>
            <Ionicons name="chevron-back" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>🏆 Top Dreams</Text>
          <View style={{ width: 38 }} />
        </View>

        {periods && periods.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            {periods.map((p) => {
              const active = p.key === activeKey;
              return (
                <TouchableOpacity key={p.key} style={[s.chip, active && s.chipActive]} onPress={() => { haptics.select(); setActiveKey(p.key); }} activeOpacity={0.8}>
                  <Text style={[s.chipTxt, active && s.chipTxtActive]}>{p.label}</Text>
                  {p.status === 'live' && <View style={s.liveDot} />}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </LinearGradient>

      {loading && !data ? (
        <View style={s.center}><ActivityIndicator color={colors.glow} size="large" /></View>
      ) : error && !data ? (
        <ErrorRetry onRetry={() => { setActiveKey((k) => k); loadPeriods(); }} />
      ) : !periods || periods.length === 0 ? (
        <View style={s.center}>
          <Ionicons name="trophy-outline" size={44} color={colors.muted} />
          <Text style={s.empty}>No Top Dreams yet.</Text>
          <Text style={s.emptyDim}>Winners are crowned every 2 months.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
          {data?.editorial ? (
            <View style={s.editorialWrap}>
              <View style={s.editorialHead}>
                <Ionicons name="sparkles" size={13} color={colors.glowStrong} />
                <Text style={s.editorialLabel}>Curator's note</Text>
              </View>
              <Text style={s.editorial}>{data.editorial}</Text>
            </View>
          ) : null}

          {(data?.entries || []).map((e) => (
            <View key={e.post.id} style={s.entry}>
              <View style={s.rankRow}>
                <View style={[s.rankPill, { borderColor: rankColor(e.rank) }]}>
                  <Text style={[s.rankPillTxt, { color: rankColor(e.rank) }]}>#{e.rank}</Text>
                </View>
                <Text style={s.engTxt}>
                  <Ionicons name="arrow-up" size={12} color={colors.subtitle} /> {e.likes}   ·   {e.comments} comments   ·   {e.shares} shares
                </Text>
              </View>
              <PostCard post={e.post} onPress={() => navigation.navigate('PostDetail', { postId: e.post.id, post: e.post })} onAuthorPress={(u) => navigation.navigate('UserProfile', { username: u })} />
              {e.ai_review ? (
                <View style={s.reviewBox}>
                  <Ionicons name="sparkles" size={12} color={colors.glowStrong} style={{ marginTop: 2 }} />
                  <Text style={s.reviewTxt}>{e.ai_review}</Text>
                </View>
              ) : null}
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { paddingTop: Platform.OS === 'ios' ? 56 : 42, paddingBottom: 10, paddingHorizontal: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '900', letterSpacing: 0.3 },
  chips: { gap: 8, paddingTop: 14, paddingHorizontal: 4 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 50, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: 'rgba(139,92,246,0.28)', borderColor: colors.borderBright },
  chipTxt: { color: colors.subtitle, fontSize: 13, fontWeight: '700' },
  chipTxtActive: { color: '#fff' },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingTop: 80 },
  empty: { color: colors.text, fontSize: 15, fontWeight: '700', marginTop: 6 },
  emptyDim: { color: colors.subtitle, fontSize: 13 },
  editorialWrap: { marginHorizontal: 12, marginTop: 12, marginBottom: 4, padding: 14, borderRadius: 14, backgroundColor: 'rgba(139,92,246,0.08)', borderWidth: 1, borderColor: colors.border },
  editorialHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  editorialLabel: { color: colors.glowStrong, fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  editorial: { color: colors.textDim, fontSize: 14, lineHeight: 20 },
  entry: { marginTop: 10 },
  rankRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, marginBottom: 2 },
  rankPill: { minWidth: 34, paddingHorizontal: 8, height: 24, borderRadius: 12, backgroundColor: 'rgba(7,6,15,0.7)', borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  rankPillTxt: { fontSize: 13, fontWeight: '900' },
  engTxt: { color: colors.subtitle, fontSize: 12, fontWeight: '600', flex: 1 },
  reviewBox: { flexDirection: 'row', gap: 7, marginHorizontal: 12, marginTop: -4, marginBottom: 4, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: 'rgba(139,92,246,0.06)', borderRadius: 12, borderWidth: 1, borderColor: colors.hairline },
  reviewTxt: { flex: 1, color: colors.textDim, fontSize: 13, lineHeight: 18, fontStyle: 'italic' },
});
