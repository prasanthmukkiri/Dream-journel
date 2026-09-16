import React, { useEffect } from 'react';
import useCachedData from '../hooks/useCachedData';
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
  // Matches are found by meaning, so a strong one often shares no symbols at
  // all. "No shared symbols" read like a failure — say what actually happened.
  if (!symbols.length) return <Text style={kw.base}>a dream a lot like yours</Text>;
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

// Single echo card: tap opens the matched dream; the button starts a chat.
const EchoCard = ({ item, index, onPress, onMessage }) => {
  const pct = Math.round((item.similarity_score || 0) * 100);
  const gradient = AVATAR_GRADIENTS[index % AVATAR_GRADIENTS.length];
  const isHighMatch = pct >= 80;

  return (
    <TouchableOpacity style={card.container} onPress={onPress} activeOpacity={0.88}>
      <LinearGradient colors={gradient} style={card.avatar} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
        <Text style={card.avatarInitial}>{(item.matched_username || '?')[0].toUpperCase()}</Text>
      </LinearGradient>

      <View style={card.body}>
        <View style={card.nameRow}>
          <Text style={card.username}>{item.matched_username}</Text>
          <Text style={[card.pct, isHighMatch && card.pctHigh]}>{pct}%</Text>
        </View>
        <HighlightedKeywords symbols={item.matched_symbols || []} />
        <TouchableOpacity style={card.msgBtn} onPress={onMessage} activeOpacity={0.85}>
          <Ionicons name="chatbubble-ellipses" size={14} color="#fff" />
          <Text style={card.msgTxt}>Message</Text>
        </TouchableOpacity>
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
  body: { flex: 1, gap: 5 },
  nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  username: { color: colors.text, fontSize: fontSize.md, fontWeight: '700', letterSpacing: 0.2, flex: 1 },
  pct: { fontSize: 18, fontWeight: '800', color: '#f97316', letterSpacing: -0.5 },
  pctHigh: { color: '#22d3ee' },
  msgBtn: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 50, backgroundColor: '#7c3aed' },
  msgTxt: { color: '#fff', fontSize: 12.5, fontWeight: '800' },
});

export default function MatchesScreen({ navigation }) {
  // Cached: the last matches render instantly while a fresh copy loads.
  const { data: matches, loading, refresh } = useCachedData('matches', async () => {
    const { data } = await getMatches();
    // Dedupe by user — one card per person (matches come highest-score first).
    const seen = new Set();
    return (data.matches || []).filter((m) => {
      if (!m.matched_user_id || seen.has(m.matched_user_id)) return false;
      seen.add(m.matched_user_id);
      return true;
    });
  });
  // Refresh when the screen regains focus so new matches appear.
  useEffect(() => navigation.addListener('focus', () => refresh()), [navigation, refresh]);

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
          <TouchableOpacity
            onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs')}
            style={styles.back}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>
            Tonight, the world{' '}
            <Text style={styles.headerItalic}>dreamt together.</Text>
          </Text>
          {/* Not "last night": matching looks back 180 days (see
              matchingService DEFAULT_WINDOW_DAYS), so promising last night was
              simply untrue. Same words as the web screen — one vocabulary. */}
          <Text style={styles.headerSub}>People who dreamt something strikingly similar to you</Text>
        </View>
      </LinearGradient>

      {loading ? (
        <ActivityIndicator color={colors.glow} size="large" style={{ flex: 1 }} />
      ) : (
        <FlatList
          data={matches || []}
          keyExtractor={(_, i) => i.toString()}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            (matches || []).length > 0 ? (
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionLabel}>STRANGERS WHO DREAMT YOURS</Text>
              </View>
            ) : null
          }
          renderItem={({ item, index }) => (
            <EchoCard
              item={item}
              index={index}
              onPress={() => navigateToDream(item)}
              onMessage={() => navigation.navigate('Chat', { match: { matched_user_id: item.matched_user_id, matched_username: item.matched_username, matched_symbols: item.matched_symbols || [] } })}
            />
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={styles.emptyCircle}>
                <Ionicons name="moon-outline" size={40} color="rgba(34,211,238,0.4)" />
              </View>
              {/* "echoes" was ECHO-era vocabulary for the same thing the rest
                  of the app calls a match. One word for one concept. */}
              <Text style={styles.emptyTitle}>No matches yet</Text>
              <Text style={styles.emptySub}>
                Share a dream publicly.{'\n'}When someone dreams something strikingly similar, you’ll both show up here.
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
    paddingTop: 52,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.07)', alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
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
