import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { Image as FastImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getMatches } from '../services/api';
import Stars from '../components/Stars';
import LoginGate from '../components/LoginGate';
import { colors, fontSize, spacing, borderRadius } from '../utils/theme';
import haptics from '../utils/haptics';
import { getToken as getTokenSecure } from '../utils/tokenStore';

const AVATAR_GRADS = [
  ['#1e40af','#7c3aed'], ['#6d28d9','#ec4899'],
  ['#0e7490','#1d4ed8'], ['#7c3aed','#db2777'],
];

const timeAgo = (d) => {
  if (!d) return '';
  const s = Math.floor((Date.now() - new Date(d)) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s/60)}m`;
  if (s < 86400) return `${Math.floor(s/3600)}h`;
  return `${Math.floor(s/86400)}d`;
};

const ConvRow = ({ item, index, onPress }) => {
  const pct = Math.round((item.similarity_score || 0) * 100);
  const grad = AVATAR_GRADS[index % AVATAR_GRADS.length];
  const isNew = index < 2;

  return (
    <TouchableOpacity style={row.container} onPress={onPress} activeOpacity={0.85}>
      {/* Avatar */}
      <LinearGradient colors={grad} style={row.avatar} start={{x:0,y:0}} end={{x:1,y:1}}>
        <Text style={row.avatarText}>{(item.matched_username||'?')[0].toUpperCase()}</Text>
        {isNew && <View style={row.onlineDot} />}
      </LinearGradient>

      {/* Content */}
      <View style={row.body}>
        <View style={row.topLine}>
          <Text style={row.name}>{item.matched_username}</Text>
          <Text style={row.time}>{timeAgo(item.matched_at)}</Text>
        </View>
        <View style={row.bottomLine}>
          <Text style={row.preview} numberOfLines={1}>
            {(item.matched_symbols||[]).length
              ? `Shared dream: ${item.matched_symbols.slice(0,2).join(', ')}`
              : 'Tap to start the conversation'}
          </Text>
          <View style={[row.matchBadge, pct >= 80 && row.matchHigh]}>
            <Text style={[row.matchText, pct >= 80 && row.matchTextHigh]}>{pct}%</Text>
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
};

const row = StyleSheet.create({
  container: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, paddingHorizontal: spacing.md,
    borderRadius: borderRadius.lg, marginBottom: 4, gap: spacing.md,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)',
  },
  avatar: {
    width: 54, height: 54, borderRadius: 27,
    alignItems: 'center', justifyContent: 'center', position: 'relative',
    shadowColor: '#7c3aed', shadowOpacity: 0.5, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 6,
  },
  avatarText: { color: '#fff', fontSize: 22, fontWeight: '800' },
  onlineDot: {
    position: 'absolute', bottom: 2, right: 2,
    width: 12, height: 12, borderRadius: 6,
    backgroundColor: '#22d3ee', borderWidth: 2, borderColor: colors.background,
  },
  body: { flex: 1 },
  topLine: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 },
  name: { color: colors.text, fontSize: fontSize.md, fontWeight: '700' },
  time: { color: colors.subtitle, fontSize: 12 },
  bottomLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  preview: { color: colors.subtitle, fontSize: fontSize.sm, flex: 1 },
  matchBadge: {
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20,
    backgroundColor: 'rgba(249,115,22,0.15)',
  },
  matchHigh: { backgroundColor: 'rgba(34,211,238,0.15)' },
  matchText: { color: '#f97316', fontSize: 11, fontWeight: '700' },
  matchTextHigh: { color: '#22d3ee' },
});

export default function MessagesScreen({ navigation }) {
  const [authed, setAuthed] = useState(null);
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const check = async () => {
      const token = await getTokenSecure();
      setAuthed(!!token);
    };
    check();
    const unsub = navigation.addListener('focus', check);
    return unsub;
  }, [navigation]);

  useEffect(() => { if (authed) load(); }, [authed]);

  const load = async () => {
    try {
      const { data } = await getMatches();
      setMatches(data.matches || []);
    } catch (_) {}
    finally { setLoading(false); }
  };

  if (authed === null) return null;
  if (!authed) return (
    <LoginGate
      icon="chatbubbles-outline"
      title="Dream Matches"
      description="Login to see people who dreamed the same things as you and start conversations."
      onLogin={() => navigation.navigate('Login')}
    />
  );

  return (
    <View style={s.container}>
      <Stars />

      {loading
        ? <ActivityIndicator color={colors.glow} size="large" style={{flex:1}} />
        : (
          <FlatList
            data={matches}
            keyExtractor={(_,i) => i.toString()}
            renderItem={({ item, index }) => (
              <ConvRow
                item={item}
                index={index}
                onPress={() => { haptics.light(); navigation.navigate('Chat', { match: item }); }}
              />
            )}
            contentContainerStyle={s.list}
            showsVerticalScrollIndicator={false}
            ListHeaderComponent={
              <View style={s.header}>
                <Text style={s.headline}>
                  Tonight, the world{'\n'}
                  <Text style={s.headlineItalic}>dreamt together.</Text>
                </Text>
                <Text style={s.sub}>
                  {matches.length} souls who shared your dream
                </Text>
                {matches.length > 0 && (
                  <Text style={s.sectionLabel}>YOUR ECHOES — STRANGERS WHO DREAMT YOURS</Text>
                )}
              </View>
            }
            ListEmptyComponent={
              <View style={s.empty}>
                <View style={s.emptyCircle}>
                  <Ionicons name="moon-outline" size={36} color="rgba(34,211,238,0.4)" />
                </View>
                <Text style={s.emptyTitle}>No echoes yet</Text>
                <Text style={s.emptySub}>Record a dream. Your matches appear here.</Text>
                <TouchableOpacity
                  style={s.recordBtn}
                  onPress={() => { haptics.medium(); navigation.navigate('Record'); }}
                >
                  <LinearGradient colors={['#5b21b6','#ec4899']} start={{x:0,y:0}} end={{x:1,y:0}} style={s.recordBtnInner}>
                    <Ionicons name="mic" size={16} color="#fff" />
                    <Text style={s.recordBtnText}>Record a Dream</Text>
                  </LinearGradient>
                </TouchableOpacity>
              </View>
            }
          />
        )
      }
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  list: { paddingHorizontal: spacing.md, paddingBottom: 110 },
  header: { paddingTop: spacing.sm, paddingBottom: spacing.lg },
  headline: { fontSize: 26, fontWeight: '700', color: colors.text, lineHeight: 34, marginBottom: 6 },
  headlineItalic: { fontStyle: 'italic', color: '#22d3ee', fontWeight: '600' },
  sub: { color: colors.subtitle, fontSize: fontSize.sm, opacity: 0.8, marginBottom: spacing.md },
  sectionLabel: { fontSize: 11, fontWeight: '700', color: colors.subtitle, letterSpacing: 1.5, opacity: 0.65 },
  empty: { alignItems: 'center', paddingTop: 60, paddingHorizontal: spacing.xl },
  emptyCircle: {
    width: 80, height: 80, borderRadius: 40,
    borderWidth: 1, borderColor: 'rgba(34,211,238,0.25)',
    alignItems: 'center', justifyContent: 'center',
    marginBottom: spacing.lg, backgroundColor: 'rgba(34,211,238,0.05)',
  },
  emptyTitle: { color: colors.text, fontSize: fontSize.xl, fontWeight: '800', marginBottom: spacing.sm },
  emptySub: { color: colors.subtitle, fontSize: fontSize.md, textAlign: 'center', lineHeight: 24, marginBottom: spacing.xl },
  recordBtn: { borderRadius: borderRadius.full, overflow: 'hidden' },
  recordBtnInner: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: spacing.xl, paddingVertical: 14 },
  recordBtnText: { color: '#fff', fontSize: fontSize.md, fontWeight: '700' },
});
