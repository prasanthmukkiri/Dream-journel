import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  ActivityIndicator, Animated, Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Stars from '../components/Stars';
import { colors, fontSize, spacing, borderRadius } from '../utils/theme';

const { width } = Dimensions.get('window');

const MOCK_TRENDING = [
  { rank: 1,  theme: 'falling',        count: 48200, pct: 98, color: '#22d3ee', icon: '🌊', delta: '+12%' },
  { rank: 2,  theme: 'flying',         count: 41000, pct: 84, color: '#8b5cf6', icon: '🦅', delta: '+8%' },
  { rank: 3,  theme: 'being chased',   count: 37500, pct: 76, color: '#ec4899', icon: '👁️', delta: '+3%' },
  { rank: 4,  theme: 'teeth falling',  count: 29800, pct: 61, color: '#f97316', icon: '🦷', delta: '-2%' },
  { rank: 5,  theme: 'water / ocean',  count: 27200, pct: 55, color: '#22d3ee', icon: '🌊', delta: '+18%' },
  { rank: 6,  theme: 'ex-partner',     count: 24600, pct: 50, color: '#a78bfa', icon: '💔', delta: '+5%' },
  { rank: 7,  theme: 'school / exams', count: 21300, pct: 43, color: '#34d399', icon: '📚', delta: 'new' },
  { rank: 8,  theme: 'death',          count: 18900, pct: 38, color: '#f87171', icon: '🌑', delta: '-1%' },
  { rank: 9,  theme: 'being late',     count: 16200, pct: 33, color: '#fbbf24', icon: '⏰', delta: '+7%' },
  { rank: 10, theme: 'paralysis',      count: 13700, pct: 28, color: '#ec4899', icon: '🔮', delta: '+4%' },
];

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
  const isUp = item.delta.startsWith('+');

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
          <View style={[row.delta, isNew && row.deltaNew, isUp && row.deltaUp]}>
            <Text style={[row.deltaText, isNew && row.deltaNewText, isUp && row.deltaUpText]}>
              {item.delta}
            </Text>
          </View>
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
        <Text style={row.count}>{(item.count / 1000).toFixed(1)}k dreamers tonight</Text>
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
  const [data] = useState(MOCK_TRENDING);
  const [topDream] = useState('falling');

  const ListHeader = () => (
    <View style={s.header}>
      <Text style={s.headline}>
        Tonight, the world{'\n'}
        <Text style={s.headlineItalic}>dreamt of {topDream}.</Text>
      </Text>
      <Text style={s.sub}>Top 10 most common dreams in the last 24 hours</Text>

      <View style={s.topCard}>
        <LinearGradient
          colors={['rgba(34,211,238,0.15)', 'rgba(139,92,246,0.1)']}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={s.topCardInner}
        >
          <Text style={s.topEmoji}>🌊</Text>
          <View>
            <Text style={s.topLabel}>MOST DREAMT TONIGHT</Text>
            <Text style={s.topTheme}>{topDream}</Text>
            <Text style={s.topCount}>48,200 dreamers · last 24 hrs</Text>
          </View>
        </LinearGradient>
      </View>

      <Text style={s.sectionLabel}>ALL RANKINGS</Text>
    </View>
  );

  return (
    <View style={s.container}>
      <Stars />
      <FlatList
        data={data}
        keyExtractor={i => i.rank.toString()}
        renderItem={({ item, index }) => <RankItem item={item} index={index} />}
        ListHeaderComponent={ListHeader}
        contentContainerStyle={s.list}
        showsVerticalScrollIndicator={false}
      />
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
});
