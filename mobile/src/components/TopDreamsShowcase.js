import React from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../utils/theme';
import haptics from '../utils/haptics';
import useCachedData from '../hooks/useCachedData';
import { fetchTopDreams } from '../services/api';

const RANK_COLORS = ['#fbbf24', '#cbd5e1', '#d8a06a']; // gold / silver / bronze, then accent
const rankColor = (rank) => RANK_COLORS[rank - 1] || colors.accent;

// A single ranked winner card in the horizontal showcase.
function TopCard({ entry, onPress }) {
  const { post, rank, likes, comments, shares, ai_review } = entry;
  const thumb = post.thumb_url || post.image_url || (post.media_type === 'image' ? post.media_url : null);
  return (
    <TouchableOpacity style={s.card} activeOpacity={0.85} onPress={() => { haptics.light(); onPress(post); }}>
      <View style={s.thumbWrap}>
        {thumb ? (
          <Image source={{ uri: thumb }} style={s.thumb} contentFit="cover" transition={150} />
        ) : (
          <LinearGradient colors={['#2a1150', '#140828']} style={s.thumb}>
            <Ionicons name="moon" size={26} color={colors.glowStrong} style={{ opacity: 0.5 }} />
          </LinearGradient>
        )}
        <View style={[s.rankBadge, { borderColor: rankColor(rank) }]}>
          <Text style={[s.rankTxt, { color: rankColor(rank) }]}>#{rank}</Text>
        </View>
      </View>

      <Text style={s.cardTitle} numberOfLines={2}>{post.title}</Text>

      <View style={s.stats}>
        <Ionicons name="arrow-up" size={12} color={colors.subtitle} />
        <Text style={s.statTxt}>{likes}</Text>
        <Ionicons name="chatbubble-outline" size={11} color={colors.subtitle} style={{ marginLeft: 8 }} />
        <Text style={s.statTxt}>{comments}</Text>
        <Ionicons name="arrow-redo-outline" size={12} color={colors.subtitle} style={{ marginLeft: 8 }} />
        <Text style={s.statTxt}>{shares}</Text>
      </View>

      {ai_review ? (
        <View style={s.reviewRow}>
          <Ionicons name="sparkles" size={11} color={colors.glowStrong} />
          <Text style={s.reviewTxt} numberOfLines={3}>{ai_review}</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

// The bi-monthly "Top Dreams" featured section — sits above the feed.
// Loads the featured period (current window, or the latest non-empty one) and
// renders nothing until there's a Top 5 to show, so it never leaves a gap.
export default function TopDreamsShowcase({ onPressPost, onSeeAll }) {
  const { data, loading } = useCachedData('topdreams:featured', async () => {
    const { data } = await fetchTopDreams();
    return data;
  });

  if (loading && !data) {
    return <View style={s.loadingWrap}><ActivityIndicator color={colors.glow} /></View>;
  }
  if (!data || !data.entries || data.entries.length === 0) return null;

  return (
    <LinearGradient
      colors={['rgba(139,92,246,0.14)', 'rgba(217,70,239,0.05)']}
      start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={s.wrap}
    >
      <View style={s.headerRow}>
        <View style={s.titleWrap}>
          <Text style={s.trophy}>🏆</Text>
          <View>
            <Text style={s.title}>Top Dreams</Text>
            <Text style={s.period}>{data.period?.label}</Text>
          </View>
        </View>
        <TouchableOpacity onPress={() => { haptics.light(); onSeeAll?.(); }} style={s.seeAll} activeOpacity={0.8}>
          <Text style={s.seeAllTxt}>Past winners</Text>
          <Ionicons name="chevron-forward" size={13} color={colors.accent} />
        </TouchableOpacity>
      </View>

      {data.editorial ? <Text style={s.editorial}>{data.editorial}</Text> : null}

      <FlatList
        data={data.entries}
        keyExtractor={(e) => `${e.rank}-${e.post.id}`}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.list}
        renderItem={({ item }) => <TopCard entry={item} onPress={onPressPost} />}
      />
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  wrap: { marginHorizontal: 12, marginTop: 4, marginBottom: 12, borderRadius: 18, borderWidth: 1, borderColor: colors.border, paddingVertical: 14, overflow: 'hidden' },
  loadingWrap: { paddingVertical: 26, alignItems: 'center' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14 },
  titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  trophy: { fontSize: 22 },
  title: { color: colors.text, fontSize: 17, fontWeight: '900', letterSpacing: 0.3 },
  period: { color: colors.accent, fontSize: 12, fontWeight: '700', marginTop: 1 },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 4, paddingLeft: 8 },
  seeAllTxt: { color: colors.accent, fontSize: 12.5, fontWeight: '700' },
  editorial: { color: colors.textDim, fontSize: 13, lineHeight: 19, paddingHorizontal: 14, marginTop: 8 },
  list: { paddingHorizontal: 12, paddingTop: 12, gap: 10 },

  card: { width: 210, backgroundColor: 'rgba(10,6,25,0.55)', borderRadius: 14, borderWidth: 1, borderColor: colors.hairline, padding: 10 },
  thumbWrap: { position: 'relative' },
  thumb: { width: '100%', height: 104, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#140828' },
  rankBadge: { position: 'absolute', top: 6, left: 6, minWidth: 30, paddingHorizontal: 6, height: 22, borderRadius: 11, backgroundColor: 'rgba(7,6,15,0.85)', borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  rankTxt: { fontSize: 12, fontWeight: '900' },
  cardTitle: { color: colors.text, fontSize: 14, fontWeight: '800', lineHeight: 18, marginTop: 9 },
  stats: { flexDirection: 'row', alignItems: 'center', marginTop: 7 },
  statTxt: { color: colors.subtitle, fontSize: 12, fontWeight: '700', marginLeft: 3 },
  reviewRow: { flexDirection: 'row', gap: 5, marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.hairline },
  reviewTxt: { flex: 1, color: colors.textDim, fontSize: 12, lineHeight: 16.5, fontStyle: 'italic' },
});
