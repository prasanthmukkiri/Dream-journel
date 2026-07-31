import React, { useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  ActivityIndicator, Animated, Dimensions, RefreshControl,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Stars from '../components/Stars';
import { colors, fontSize, spacing, borderRadius } from '../utils/theme';
import { getTrending } from '../services/api';
import useCachedData from '../hooks/useCachedData';

// Real trending has no icon/colour, so derive them from the symbol name.
const TREND_EMOJI = {
  falling: '🕳️', flying: '🦅', fly: '🦅', water: '🌊', ocean: '🌊', sea: '🌊', wave: '🌊',
  teeth: '🦷', chase: '👁️', chased: '👁️', running: '🏃', death: '🌑', dead: '💀', school: '📚',
  exam: '📚', late: '⏰', paralysis: '🔮', ex: '💔', snake: '🐍', fire: '🔥', house: '🏠',
  home: '🏠', car: '🚗', money: '💰', baby: '👶', flood: '🌊', storm: '⛈️', moon: '🌙',
  stars: '🌟', star: '🌟', mirror: '🪞', door: '🚪', stairs: '🪜', staircase: '🪜', maze: '🌀',
  forest: '🌲', mountain: '⛰️', bridge: '🌉', train: '🚆', flight: '🛫', ghost: '👻',
};
const TREND_PALETTE = ['#22d3ee', '#8b5cf6', '#ec4899', '#f97316', '#22d3ee', '#a78bfa', '#34d399', '#f87171', '#fbbf24', '#c084fc'];
const trendIcon = (theme) => {
  const k = String(theme || '').toLowerCase().trim();
  if (TREND_EMOJI[k]) return TREND_EMOJI[k];
  for (const root of Object.keys(TREND_EMOJI)) if (k.includes(root)) return TREND_EMOJI[root];
  return '💭';
};

const { width } = Dimensions.get('window');

const BAR_MAX = width - 100 - spacing.lg * 2;
const MEDALS = ['🥇', '🥈', '🥉'];

const RankItem = ({ item, index }) => {
  const barWidth = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(barWidth, {
      toValue: (item.pct / 100) * BAR_MAX,
      duration: 800,
      delay: index * 80,
      useNativeDriver: false,
    }).start();
  }, []);

  const isTop3 = item.rank <= 3;
  const isNew = item.delta === 'new';
  const isUp = !!item.delta && item.delta.startsWith('+');

  return (
    <View style={[row.container, isTop3 && row.containerTop]}>
      {isTop3 && (
        <LinearGradient
          colors={['rgba(139,92,246,0.08)', 'transparent']}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFillObject}
        />
      )}

      {/* Rank */}
      <View style={row.rankCol}>
        {isTop3
          ? <Text style={row.medal}>{MEDALS[item.rank - 1]}</Text>
          : <Text style={row.rank}>{item.rank}</Text>
        }
      </View>

      {/* Icon */}
      <Text style={row.icon}>{item.icon}</Text>

      {/* Theme + bar */}
      <View style={row.body}>
        <View style={row.topLine}>
          <Text style={[row.theme, isTop3 && row.themeTop]}>{item.theme}</Text>
          {item.delta ? (
            <View style={[row.delta, isNew && row.deltaNew, isUp && row.deltaUp]}>
              <Text style={[row.deltaText, isNew && row.deltaNewText, isUp && row.deltaUpText]}>
                {item.delta}
              </Text>
            </View>
          ) : null}
        </View>
        <View style={row.barBg}>
          <Animated.View style={[row.barFill, { width: barWidth }]}>
            <LinearGradient
              colors={[item.color, item.color + '66']}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
              style={row.barGrad}
            />
          </Animated.View>
        </View>
        <Text style={row.count}>{item.count >= 1000 ? `${(item.count / 1000).toFixed(1)}k` : item.count} dreamer{item.count === 1 ? '' : 's'} · 24h</Text>
      </View>
    </View>
  );
};

const row = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.lg,
    marginBottom: 6,
    overflow: 'hidden',
  },
  containerTop: {
    borderWidth: 1,
    borderColor: 'rgba(139,92,246,0.15)',
    backgroundColor: 'rgba(255,255,255,0.02)',
  },
  rankCol: { width: 30, alignItems: 'center' },
  rank: { color: colors.subtitle, fontSize: fontSize.md, fontWeight: '700' },
  medal: { fontSize: 22 },
  icon: { fontSize: 22, marginHorizontal: 10 },
  body: { flex: 1 },
  topLine: { flexDirection: 'row', alignItems: 'center', marginBottom: 7 },
  theme: { color: colors.text, fontSize: fontSize.md, fontWeight: '600', flex: 1, textTransform: 'capitalize' },
  themeTop: { fontWeight: '800', fontSize: fontSize.lg },
  delta: {
    paddingHorizontal: 7, paddingVertical: 2,
    borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.06)',
  },
  deltaUp: { backgroundColor: 'rgba(34,211,238,0.12)' },
  deltaNew: { backgroundColor: 'rgba(139,92,246,0.2)' },
  deltaText: { fontSize: 11, color: colors.subtitle, fontWeight: '600' },
  deltaUpText: { color: '#22d3ee' },
  deltaNewText: { color: '#8b5cf6' },
  barBg: { height: 5, backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 3, marginBottom: 5, overflow: 'hidden' },
  barFill: { height: 5, borderRadius: 3, overflow: 'hidden' },
  barGrad: { flex: 1, borderRadius: 3 },
  count: { color: colors.subtitle, fontSize: 11 },
});

export default function TrendingScreen({ navigation }) {
  // Real trending: top dream symbols in the last 24h. Cached for instant render.
  const { data: feed, loading, refreshing, refresh } = useCachedData('trending', async () => {
    const { data } = await getTrending();
    return {
      items: (data.trending || []).map((t, i) => ({
        ...t,
        icon: trendIcon(t.theme),
        color: TREND_PALETTE[i % TREND_PALETTE.length],
      })),
      topDream: data.topDream || null,
      totalDreams: data.totalDreams || 0,
    };
  });
  const items = feed?.items || [];
  const topDream = feed?.topDream;
  const topItem = items[0];

  const ListHeader = () => (
    <View style={s.header}>
      <Text style={s.headline}>
        Tonight, the world{'\n'}
        <Text style={s.headlineItalic}>dreamt of {topDream || '…'}.</Text>
      </Text>
      <Text style={s.sub}>Top 10 most common dream symbols in the last 24 hours</Text>

      {topItem ? (
        <View style={s.topCard}>
          <LinearGradient
            colors={['rgba(34,211,238,0.15)', 'rgba(139,92,246,0.1)']}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={s.topCardInner}
          >
            <Text style={s.topEmoji}>{topItem.icon}</Text>
            <View>
              <Text style={s.topLabel}>MOST DREAMT TONIGHT</Text>
              <Text style={s.topTheme}>{topItem.theme}</Text>
              <Text style={s.topCount}>{topItem.count.toLocaleString()} dreamer{topItem.count === 1 ? '' : 's'} · last 24 hrs</Text>
            </View>
          </LinearGradient>
        </View>
      ) : null}

      {items.length ? <Text style={s.sectionLabel}>ALL RANKINGS</Text> : null}
    </View>
  );

  return (
    <View style={s.container}>
      <Stars />
      {loading && !items.length ? (
        <View style={s.center}><ActivityIndicator color={colors.glow} size="large" /></View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={i => i.rank.toString()}
          renderItem={({ item, index }) => <RankItem item={item} index={index} />}
          ListHeaderComponent={ListHeader}
          contentContainerStyle={s.list}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => refresh(true)} tintColor="#22d3ee" />}
          ListEmptyComponent={
            <View style={s.center}>
              <Text style={{ fontSize: 40 }}>🌙</Text>
              <Text style={s.emptyTxt}>No public dreams in the last 24 hours yet.</Text>
              <Text style={s.emptyDim}>Trends appear once the community starts dreaming.</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  list: { paddingHorizontal: spacing.md, paddingBottom: 110 },
  header: { paddingTop: spacing.md, paddingBottom: spacing.lg },
  headline: { fontSize: 27, fontWeight: '900', color: colors.text, lineHeight: 36, marginBottom: 6, letterSpacing: 0.2 },
  headlineItalic: { fontStyle: 'italic', color: '#22d3ee', fontWeight: '700' },
  sub: { color: colors.subtitle, fontSize: fontSize.sm, marginBottom: spacing.lg, opacity: 0.8 },
  topCard: { borderRadius: borderRadius.xl, overflow: 'hidden', marginBottom: spacing.lg, shadowColor: '#22d3ee', shadowOpacity: 0.35, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 10 },
  topCardInner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    padding: spacing.lg,
    borderWidth: 1, borderColor: 'rgba(34,211,238,0.3)', borderRadius: borderRadius.xl,
  },
  topEmoji: { fontSize: 44 },
  topLabel: { fontSize: 10, color: '#22d3ee', fontWeight: '700', letterSpacing: 1.5, marginBottom: 4 },
  topTheme: { fontSize: 26, fontWeight: '800', color: colors.text, textTransform: 'capitalize' },
  topCount: { color: colors.subtitle, fontSize: fontSize.sm, marginTop: 3 },
  sectionLabel: { fontSize: 11, fontWeight: '700', color: colors.subtitle, letterSpacing: 1.5, opacity: 0.7, marginBottom: spacing.sm },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, paddingTop: 120 },
  emptyTxt: { color: colors.text, fontSize: 15, fontWeight: '700', marginTop: 8, textAlign: 'center' },
  emptyDim: { color: colors.subtitle, fontSize: 13, textAlign: 'center', paddingHorizontal: 40, marginTop: 2 },
});
