import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { getMatches } from '../services/api';
import Stars from '../components/Stars';
import { colors, spacing, fontSize, borderRadius } from '../utils/theme';

const { width } = Dimensions.get('window');

// Gradient avatar colors per index
const AVATAR_GRADIENTS = [
  ['#1e40af', '#7c3aed'],
  ['#6d28d9', '#ec4899'],
  ['#0e7490', '#1d4ed8'],
  ['#7c3aed', '#db2777'],
  ['#065f46', '#0e7490'],
  ['#92400e', '#b45309'],
];

// Highlight shared keywords in "also dreamt of X · Y"
const HighlightedKeywords = ({ symbols = [] }) => {
  if (!symbols.length) return <Text style={kw.base}>No shared symbols</Text>;
  return (
    <Text style={kw.base}>
      also dreamt of{' '}
      {symbols.slice(0, 3).map((sym, i) => (
        <Text key={i}>
          <Text style={kw.highlight}>{sym}</Text>
          {i < Math.min(symbols.length, 3) - 1 && <Text style={kw.dot}> · </Text>}
        </Text>
      ))}
    </Text>
  );
};

const kw = StyleSheet.create({
  base: { color: colors.subtitle, fontSize: fontSize.sm, lineHeight: 20, flexShrink: 1 },
  highlight: { color: '#22d3ee', fontWeight: '600' },
  dot: { color: colors.subtitle },
});

// Single echo card matching the reference exactly
const EchoCard = ({ item, index, onPress }) => {
  const pct = Math.round((item.similarity_score || 0) * 100);
  const gradient = AVATAR_GRADIENTS[index % AVATAR_GRADIENTS.length];
  const isHighMatch = pct >= 80;

  return (
    <TouchableOpacity style={card.container} onPress={onPress} activeOpacity={0.88}>
      {/* Gradient avatar square */}
      <LinearGradient colors={gradient} style={card.avatar} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
        <Text style={card.avatarInitial}>
          {(item.matched_username || '?')[0].toUpperCase()}
        </Text>
      </LinearGradient>

      {/* Middle content */}
      <View style={card.body}>
        <Text style={card.username}>{item.matched_username}</Text>
        <HighlightedKeywords symbols={item.matched_symbols || []} />
      </View>

      {/* Match % */}
      <View style={card.matchCol}>
        <Text style={[card.pct, isHighMatch && card.pctHigh]}>{pct}%</Text>
        <Text style={card.matchLabel}>MATCH</Text>
      </View>
    </TouchableOpacity>
  );
};

const card = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    gap: spacing.md,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  avatarInitial: {
    fontSize: 22,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.9)',
  },
  body: { flex: 1, gap: 4 },
  username: { color: colors.text, fontSize: fontSize.md, fontWeight: '700', letterSpacing: 0.2 },
  matchCol: { alignItems: 'flex-end', flexShrink: 0 },
  pct: { fontSize: 20, fontWeight: '800', color: '#f97316', letterSpacing: -0.5 },
  pctHigh: { color: '#22d3ee' },
  matchLabel: { fontSize: 9, color: colors.subtitle, letterSpacing: 1.5, fontWeight: '600', marginTop: 1 },
});

export default function MatchesScreen({ navigation }) {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { loadMatches(); }, []);

  const loadMatches = async () => {
    setLoading(true);
    try {
      const { data } = await getMatches();
      setMatches(data.matches || []);
    } catch (_) {
    } finally {
      setLoading(false);
    }
  };

  const navigateToDream = (item) =>
    navigation.navigate('DreamResult', {
      dream: {
        id: item.matched_dream_id,
        image_url: item.matched_image_url,
        title: item.matched_title,
        symbols: item.matched_symbols,
        transcript: '',
        username: item.matched_username,
      },
    });

  return (
    <View style={styles.container}>
      <Stars />

      {/* Header */}
      <LinearGradient colors={['rgba(59,7,100,0.9)', 'transparent']} style={styles.headerBg}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>
            Tonight, the world{' '}
            <Text style={styles.headerItalic}>dreamt together.</Text>
          </Text>
          <Text style={styles.headerSub}>Souls who shared your dream last night</Text>
        </View>
      </LinearGradient>

      {loading ? (
        <ActivityIndicator color={colors.glow} size="large" style={{ flex: 1 }} />
      ) : (
        <FlatList
          data={matches}
          keyExtractor={(_, i) => i.toString()}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            matches.length > 0 ? (
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionLabel}>YOUR ECHOES — STRANGERS WHO DREAMT YOURS</Text>
              </View>
            ) : null
          }
          renderItem={({ item, index }) => (
            <EchoCard item={item} index={index} onPress={() => navigateToDream(item)} />
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={styles.emptyCircle}>
                <Ionicons name="moon-outline" size={40} color="rgba(34,211,238,0.4)" />
              </View>
              <Text style={styles.emptyTitle}>No echoes yet</Text>
              <Text style={styles.emptySub}>
                Record a dream tonight.{'\n'}Your echoes are out there.
              </Text>
              <TouchableOpacity
                style={styles.recordBtn}
                onPress={() => navigation.navigate('Record')}
              >
                <LinearGradient
                  colors={['#5b21b6', '#ec4899']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.recordBtnInner}
                >
                  <Ionicons name="mic" size={16} color="#fff" />
                  <Text style={styles.recordBtnText}>Record a Dream</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  headerBg: { paddingBottom: spacing.md },
  header: {
    paddingTop: 58,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '700',
    color: colors.text,
    lineHeight: 34,
    marginBottom: 6,
  },
  headerItalic: {
    fontStyle: 'italic',
    color: '#22d3ee',
    fontWeight: '600',
  },
  headerSub: {
    fontSize: fontSize.sm,
    color: colors.subtitle,
    opacity: 0.8,
  },
  sectionHeader: {
    marginBottom: spacing.sm,
    paddingTop: spacing.xs,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.subtitle,
    letterSpacing: 1.5,
    opacity: 0.7,
  },
  list: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: 110,
  },
  empty: { alignItems: 'center', paddingTop: 60, paddingHorizontal: spacing.xl },
  emptyCircle: {
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 1,
    borderColor: 'rgba(34,211,238,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
    backgroundColor: 'rgba(34,211,238,0.05)',
  },
  emptyTitle: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: '800',
    marginBottom: spacing.sm,
  },
  emptySub: {
    color: colors.subtitle,
    fontSize: fontSize.md,
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: spacing.xl,
  },
  recordBtn: { borderRadius: borderRadius.full, overflow: 'hidden' },
  recordBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing.xl,
    paddingVertical: 14,
  },
  recordBtnText: { color: '#fff', fontSize: fontSize.md, fontWeight: '700' },
});
