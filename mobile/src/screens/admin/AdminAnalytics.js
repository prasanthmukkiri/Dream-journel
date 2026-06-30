import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { adminAnalytics } from '../../services/api';
import { colors } from '../../utils/theme';
import ErrorRetry from '../../components/ErrorRetry';

// Simple bar chart from a [{day,n}] series
const BarChart = ({ data, tint }) => {
  const max = Math.max(1, ...data.map((d) => Number(d.n)));
  if (!data.length) return <Text style={s.dim}>No data in the last 14 days.</Text>;
  return (
    <View style={s.chart}>
      {data.map((d, i) => (
        <View key={i} style={s.barCol}>
          <View style={[s.bar, { height: `${(Number(d.n) / max) * 100}%`, backgroundColor: tint }]} />
        </View>
      ))}
    </View>
  );
};

export default function AdminAnalytics() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try { const { data } = await adminAnalytics(); setData(data); }
    catch (_) { setError(true); } finally { setLoading(false); setRefreshing(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (loading) return <View style={s.center}><ActivityIndicator color="#a855f7" /></View>;
  if (!data) return <ErrorRetry onRetry={() => { setLoading(true); load(); }} message={error ? "Couldn't load analytics — check your connection." : 'No analytics yet.'} />;

  const totalSignups = data.signups.reduce((a, b) => a + Number(b.n), 0);
  const totalDreams = data.dreamsDaily.reduce((a, b) => a + Number(b.n), 0);
  const ratingTotal = data.ratingDistribution.reduce((a, b) => a + Number(b.n), 0);

  return (
    <ScrollView contentContainerStyle={s.scroll} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor="#a855f7" />}>
      <View style={s.card}>
        <View style={s.head}><Text style={s.title}>Signups</Text><Text style={s.sub}>{totalSignups} in 14 days</Text></View>
        <BarChart data={data.signups} tint="#a855f7" />
      </View>

      <View style={s.card}>
        <View style={s.head}><Text style={s.title}>Dreams shared</Text><Text style={s.sub}>{totalDreams} in 14 days</Text></View>
        <BarChart data={data.dreamsDaily} tint="#ec4899" />
      </View>

      <View style={s.card}>
        <Text style={s.title}>Rating distribution</Text>
        {ratingTotal === 0 ? <Text style={s.dim}>No ratings yet.</Text> : [5, 4, 3, 2, 1].map((star) => {
          const row = data.ratingDistribution.find((r) => Number(r.rating) === star);
          const n = row ? Number(row.n) : 0;
          return (
            <View key={star} style={s.rateRow}>
              <Text style={s.rateStar}>{star}★</Text>
              <View style={s.rateTrack}><View style={[s.rateFill, { width: `${(n / ratingTotal) * 100}%` }]} /></View>
              <Text style={s.rateN}>{n}</Text>
            </View>
          );
        })}
      </View>

      <View style={s.card}>
        <Text style={s.title}>Top dreams</Text>
        {data.topDreams.length === 0 ? <Text style={s.dim}>No public dreams yet.</Text> : data.topDreams.map((d, i) => (
          <View key={d.id} style={s.topRow}>
            <Text style={s.rank}>{i + 1}</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.topTitle} numberOfLines={1}>{d.title || 'Untitled dream'}</Text>
              <Text style={s.topMeta}>@{d.username}</Text>
            </View>
            <View style={s.likes}><Ionicons name="heart" size={13} color="#ec4899" /><Text style={s.likeN}>{d.like_count || 0}</Text></View>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  dim: { color: colors.subtitle, fontSize: 13 },
  scroll: { padding: 16, paddingBottom: 30 },
  card: { backgroundColor: colors.card, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: colors.border, marginBottom: 14 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 14 },
  title: { color: '#fff', fontSize: 15, fontWeight: '800' },
  sub: { color: colors.subtitle, fontSize: 12 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 90 },
  barCol: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: 3, minHeight: 3 },
  rateRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 5 },
  rateStar: { color: colors.accent, fontSize: 12, width: 24, fontWeight: '700' },
  rateTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.07)', overflow: 'hidden' },
  rateFill: { height: '100%', backgroundColor: '#fbbf24', borderRadius: 4 },
  rateN: { color: colors.subtitle, fontSize: 12, width: 24, textAlign: 'right' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  rank: { color: '#c4b5fd', fontSize: 15, fontWeight: '900', width: 20 },
  topTitle: { color: '#fff', fontSize: 13, fontWeight: '600' },
  topMeta: { color: colors.subtitle, fontSize: 11, marginTop: 1 },
  likes: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  likeN: { color: '#fff', fontSize: 12, fontWeight: '700' },
});
