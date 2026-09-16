import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity, FlatList,
  ScrollView, Platform, StatusBar, Keyboard,
} from 'react-native';
import { Image as FastImage } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { searchDreams, searchUsers, getTrending } from '../services/api';
import { colors } from '../utils/theme';
import Stars from '../components/Stars';
import PostCard from '../components/PostCard';
import { FeedSkeleton } from '../components/Skeleton';
import haptics from '../utils/haptics';

const TOP = (Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 52) + 8;

// The trending window widens only as far as it needs to, so it can come back as
// 24 hours or as a year. Say which, in the words a person would use.
const windowLabel = (hours) => {
  if (!hours) return '';
  if (hours <= 24) return 'today';
  if (hours < 24 * 7) return `last ${Math.round(hours / 24)} days`;
  if (hours < 24 * 30) return `last ${Math.round(hours / 24 / 7)} weeks`;
  if (hours < 24 * 365) return `last ${Math.round(hours / 24 / 30)} months`;
  return 'this year';
};
const avatarFor = (u) => u?.avatar_url || `https://api.dicebear.com/7.x/thumbs/png?seed=${u?.username || 'x'}`;

const UserRow = ({ u, onPress }) => (
  <TouchableOpacity style={s.userRow} onPress={onPress} activeOpacity={0.8}>
    <FastImage source={{ uri: avatarFor(u) }} style={s.uAvatar} />
    <View style={{ flex: 1 }}>
      <Text style={s.uName}>@{u.username}</Text>
      {u.full_name ? <Text style={s.uFull} numberOfLines={1}>{u.full_name}</Text> : null}
    </View>
    <Ionicons name="chevron-forward" size={18} color={colors.muted} />
  </TouchableOpacity>
);

export default function SearchScreen({ navigation, route }) {
  const [q, setQ] = useState(route?.params?.q || ''); // deep-link: tapping a dream symbol prefills the search
  const [tab, setTab] = useState('dreams'); // dreams | people
  const [dreams, setDreams] = useState([]);
  const [people, setPeople] = useState([]);
  const [trending, setTrending] = useState([]);
  const [trendWindow, setTrendWindow] = useState('');
  const [loading, setLoading] = useState(false);
  const debounce = useRef();
  const reqId = useRef(0); // guards against out-of-order responses

  useEffect(() => {
    getTrending().then((r) => {
      setTrending(r.data.trending || []);
      setTrendWindow(windowLabel(r.data.windowHours));
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    // Bump on every keystroke (incl. clearing) so any in-flight request from an
    // earlier query is invalidated and can't overwrite the current results.
    const myId = ++reqId.current;
    const term = q.trim();
    if (!term) { setDreams([]); setPeople([]); setLoading(false); return; }
    setLoading(true);
    debounce.current = setTimeout(async () => {
      try {
        const [d, p] = await Promise.all([searchDreams(term), searchUsers(term)]);
        if (myId !== reqId.current) return; // a newer search superseded this one
        setDreams(d.data.posts || []);
        setPeople(p.data.users || []);
      } catch (_) {
        if (myId !== reqId.current) return;
      } finally {
        if (myId === reqId.current) setLoading(false);
      }
    }, 350);
    return () => { if (debounce.current) clearTimeout(debounce.current); };
  }, [q]);

  const hasQuery = q.trim().length > 0;
  const pickTopic = (t) => { haptics.select(); setTab('dreams'); setQ(t); };

  return (
    <View style={s.container}>
      <Stars />

      {/* Search bar */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs')} style={s.back}>
          <Ionicons name="arrow-back" size={23} color={colors.text} />
        </TouchableOpacity>
        <View style={s.searchBox}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            style={s.input}
            placeholder="Search dreams, people, moods…"
            placeholderTextColor={colors.muted}
            value={q}
            onChangeText={setQ}
            autoFocus
            returnKeyType="search"
            autoCapitalize="none"
          />
          {q.length > 0 && (
            <TouchableOpacity onPress={() => setQ('')}><Ionicons name="close-circle" size={18} color={colors.muted} /></TouchableOpacity>
          )}
        </View>
      </View>

      {!hasQuery ? (
        // ── Discover ──
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 60 }}>
          {/* The window is adaptive (see /api/dreams/trending): it starts at 24h
              and widens only as far as it must to find 10 themes. Say which
              period the list actually covers, so "trending" never implies a
              recency the data doesn't have. */}
          <Text style={s.sectionLabel}>🔥 TRENDING DREAM THEMES{trendWindow ? `  ·  ${trendWindow}` : ''}</Text>
          {trending.length === 0 ? (
            <Text style={s.dim}>No trends yet — be the first to dream tonight.</Text>
          ) : (
            <View style={s.chips}>
              {trending.map((t) => (
                <TouchableOpacity key={t.theme} style={s.chip} onPress={() => pickTopic(t.theme)} activeOpacity={0.8}>
                  <Text style={s.chipRank}>{t.rank}</Text>
                  <Text style={s.chipTxt}>{t.theme}</Text>
                  <Text style={s.chipCount}>{t.count}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
          <Text style={[s.sectionLabel, { marginTop: 28 }]}>✨ TRY SEARCHING</Text>
          <View style={s.chips}>
            {['flying', 'falling', 'water', 'chase', 'family', 'nightmare'].map((t) => (
              <TouchableOpacity key={t} style={[s.chip, s.chipGhost]} onPress={() => pickTopic(t)} activeOpacity={0.8}>
                <Text style={s.chipTxt}>{t}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      ) : (
        <>
          {/* Tabs */}
          <View style={s.tabs}>
            {[['dreams', `Dreams ${dreams.length}`], ['people', `People ${people.length}`]].map(([k, label]) => (
              <TouchableOpacity key={k} style={[s.tab, tab === k && s.tabOn]} onPress={() => { haptics.select(); setTab(k); }} activeOpacity={0.8}>
                <Text style={[s.tabTxt, tab === k && s.tabTxtOn]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {loading ? (
            <FeedSkeleton count={3} />
          ) : tab === 'dreams' ? (
            <FlatList
              data={dreams}
              keyExtractor={(p) => p.id}
              keyboardShouldPersistTaps="handled"
              onScrollBeginDrag={Keyboard.dismiss}
              contentContainerStyle={{ paddingTop: 6, paddingBottom: 80, flexGrow: 1 }}
              renderItem={({ item }) => <PostCard post={item} onPress={() => navigation.navigate('PostDetail', { postId: item.id, post: item })} onAuthorPress={(u) => navigation.navigate('UserProfile', { username: u })} />}
              ListEmptyComponent={<Empty icon="moon-outline" text={`No dreams match “${q.trim()}”`} />}
            />
          ) : (
            <FlatList
              data={people}
              keyExtractor={(u) => u.id}
              keyboardShouldPersistTaps="handled"
              onScrollBeginDrag={Keyboard.dismiss}
              contentContainerStyle={{ paddingTop: 6, paddingBottom: 80, flexGrow: 1 }}
              renderItem={({ item }) => <UserRow u={item} onPress={() => navigation.navigate('UserProfile', { username: item.username })} />}
              ListEmptyComponent={<Empty icon="people-outline" text={`No people match “${q.trim()}”`} />}
            />
          )}
        </>
      )}
    </View>
  );
}

const Empty = ({ icon, text }) => (
  <View style={s.empty}>
    <View style={s.emptyIcon}><Ionicons name={icon} size={40} color="#8b5cf6" /></View>
    <Text style={s.emptyTxt}>{text}</Text>
  </View>
);

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingTop: TOP, paddingBottom: 10 },
  back: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 14, paddingHorizontal: 12, height: 44, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  input: { flex: 1, color: colors.text, fontSize: 15 },

  tabs: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
  tab: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 50, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  tabOn: { backgroundColor: 'rgba(139,92,246,0.28)', borderColor: 'rgba(139,92,246,0.6)' },
  tabTxt: { color: colors.subtitle, fontSize: 13, fontWeight: '700' },
  tabTxtOn: { color: '#fff' },

  sectionLabel: { color: '#a78bfa', fontSize: 11, fontWeight: '800', letterSpacing: 1.5, marginBottom: 14 },
  dim: { color: colors.muted, fontSize: 13 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: 'rgba(139,92,246,0.14)', borderRadius: 50, paddingHorizontal: 13, paddingVertical: 9, borderWidth: 1, borderColor: 'rgba(139,92,246,0.3)' },
  chipGhost: { backgroundColor: 'rgba(255,255,255,0.05)', borderColor: 'rgba(255,255,255,0.1)' },
  chipRank: { color: '#c4b5fd', fontSize: 11, fontWeight: '900' },
  chipTxt: { color: '#fff', fontSize: 13, fontWeight: '700', textTransform: 'capitalize' },
  chipCount: { color: colors.muted, fontSize: 11, fontWeight: '700' },

  userRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  uAvatar: { width: 46, height: 46, borderRadius: 23, borderWidth: 1.5, borderColor: 'rgba(139,92,246,0.3)' },
  uName: { color: colors.text, fontSize: 15, fontWeight: '800' },
  uFull: { color: colors.subtitle, fontSize: 13, marginTop: 1 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(245,158,11,0.13)', borderRadius: 20, paddingHorizontal: 9, paddingVertical: 4 },
  streakTxt: { color: '#f59e0b', fontSize: 12, fontWeight: '800' },

  empty: { alignItems: 'center', paddingTop: 70 },
  emptyIcon: { width: 78, height: 78, borderRadius: 39, backgroundColor: 'rgba(139,92,246,0.12)', alignItems: 'center', justifyContent: 'center', marginBottom: 16, borderWidth: 1, borderColor: 'rgba(139,92,246,0.25)' },
  emptyTxt: { color: colors.subtitle, fontSize: 14, textAlign: 'center', paddingHorizontal: 30, lineHeight: 21 },
});
