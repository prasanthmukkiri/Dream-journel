import React, { useState, useCallback, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Alert, Dimensions, RefreshControl,
  Platform, StatusBar, Share,
} from 'react-native';
import Animated, {
  useSharedValue, useAnimatedScrollHandler, useAnimatedStyle, interpolate, Extrapolation,
} from 'react-native-reanimated';
import { Image as FastImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { getProfile, getMyDreams, deleteDream, getUnreadCount, getWallet } from '../services/api';
import { onPostDeleted, onPostUpdated, emitPostDeleted } from '../utils/postEvents';
import Stars from '../components/Stars';
import { Skeleton, JournalSkeleton } from '../components/Skeleton';
import DreamCalendar from '../components/DreamCalendar';
import { colors, fontSize, borderRadius, fonts, tabBarReserve } from '../utils/theme';
import haptics from '../utils/haptics';
import useCachedData from '../hooks/useCachedData';

const SERIF = fonts.display; // Fraunces — shared display serif with web
// Written as a code point so the source file stays plain ASCII.
const FIRE = String.fromCodePoint(0x1F525);

const STATUS_TOP = Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 52;

const COVERS = [
  ['#3b1d8a', '#7c3aed', '#1a0830'],
  ['#7a1540', '#db2777', '#2a0a20'],
  ['#0a3a52', '#0891b2', '#08121c'],
  ['#4338ca', '#6d28d9', '#0e0a24'],
  ['#6b1a4a', '#a21caf', '#1a0820'],
];
const coverFor = (name = '') => {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return COVERS[Math.abs(h) % COVERS.length];
};

const ZODIAC = [
  { sign: 'Capricorn', lo: 1222, hi: 9999, emoji: '♑' }, { sign: 'Aquarius', lo: 120, hi: 218, emoji: '♒' },
  { sign: 'Pisces', lo: 219, hi: 320, emoji: '♓' }, { sign: 'Aries', lo: 321, hi: 419, emoji: '♈' },
  { sign: 'Taurus', lo: 420, hi: 520, emoji: '♉' }, { sign: 'Gemini', lo: 521, hi: 620, emoji: '♊' },
  { sign: 'Cancer', lo: 621, hi: 722, emoji: '♋' }, { sign: 'Leo', lo: 723, hi: 822, emoji: '♌' },
  { sign: 'Virgo', lo: 823, hi: 922, emoji: '♍' }, { sign: 'Libra', lo: 923, hi: 1022, emoji: '♎' },
  { sign: 'Scorpio', lo: 1023, hi: 1121, emoji: '♏' }, { sign: 'Sagittarius', lo: 1122, hi: 1221, emoji: '♐' },
];
const getZodiac = (dob) => {
  if (!dob) return null;
  const d = new Date(dob);
  const md = (d.getMonth() + 1) * 100 + d.getDate();
  return ZODIAC.find(z => md >= z.lo && md <= z.hi) || ZODIAC[0];
};

// ── Main screen ──────────────────────────────────────────────────────────────
export default function ProfileScreen({ navigation }) {
  const [filter, setFilter] = useState('all'); // all | public | private
  const [unread, setUnread] = useState(0);
  const [coins, setCoins] = useState(null);

  // Last-seen profile + journal render instantly (even after an app restart);
  // the focus effect below refreshes them in the background.
  const { data: prof, loading, refreshing, refresh, setData } = useCachedData(
    'profile:me',
    async () => {
      const stored = JSON.parse(await AsyncStorage.getItem('user') || '{}');
      let user = stored;
      try {
        const { data } = await getProfile(stored.username);
        user = data.user;
      } catch (_) {}
      const { data: dreamsData } = await getMyDreams();
      return { user, dreams: dreamsData.dreams || [] };
    },
    { autoFetch: false }
  );
  const user = prof?.user ?? null;
  const streak = Number(user?.dream_streak) || 0;
  // The profile is fetched on focus (autoFetch is off), so `user` is null for a
  // moment on a cold start — and longer if the network is slow. Reading the
  // stored username up front means the Followers/Following taps work in that
  // window instead of silently doing nothing.
  const [storedUsername, setStoredUsername] = useState(null);
  useEffect(() => {
    AsyncStorage.getItem('user')
      .then((raw) => { try { setStoredUsername(JSON.parse(raw || '{}').username || null); } catch (_) {} })
      .catch(() => {});
  }, []);
  const followUsername = user?.username || storedUsername;
  const dreams = prof?.dreams || [];

  useFocusEffect(useCallback(() => {
    refresh();
    getUnreadCount().then((r) => setUnread(r.data.count || 0)).catch(() => {});
    getWallet().then((r) => setCoins(r.data.balance)).catch(() => {});
  }, [refresh]));

  // Keep the journal in sync when a post is deleted elsewhere (e.g. PostDetail).
  useEffect(() => onPostDeleted((id) => setData(prev => prev && { ...prev, dreams: prev.dreams.filter(d => d.id !== id) })), [setData]);
  // …and when one is edited, so the journal shows the new title/visual.
  useEffect(() => onPostUpdated((patch) => setData(prev => prev && { ...prev, dreams: prev.dreams.map(d => (d.id === patch.id ? { ...d, ...patch } : d)) })), [setData]);

  const handleDelete = useCallback((id) => {
    Alert.alert('Delete Dream', 'Permanently delete this dream and its images?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          haptics.warning();
          try {
            await deleteDream(id);
            setData(prev => prev && { ...prev, dreams: prev.dreams.filter(d => d.id !== id) });
            emitPostDeleted(id);
          } catch (_) { Alert.alert('Error', 'Could not delete. Try again.'); }
        },
      },
    ]);
  }, [setData]);

  const zodiac = getZodiac(user?.dob);
  const totalLikes = dreams.reduce((sum, d) => sum + (d.like_count || 0), 0);
  const cover = coverFor(user?.username || 'me');
  const pubCount = dreams.filter((d) => d.is_public).length;
  const shown = filter === 'all' ? dreams : dreams.filter((d) => (filter === 'public' ? d.is_public : !d.is_public));

  const openPost = (d) => navigation.navigate('PostDetail', {
    postId: d.id,
    post: {
      id: d.id, group: 'Dreams', author_id: user?.id, author: user?.username,
      title: d.title || 'Untitled dream', body: d.transcript || '',
      media_type: d.video_url ? 'video' : d.image_url ? 'image' : 'none',
      image_url: d.image_url || null, video_url: d.video_url || null,
      score: d.score || 0, comment_count: d.comment_count || 0, my_vote: 0, created_at: d.created_at,
    },
  });

  // The cover is meant to run edge-to-edge under the system status bar, which
  // looks right at the top of the page — but once the journal scrolls up, dream
  // titles and stats collided with the clock. Fade an opaque strip in as soon as
  // anything scrolls under it, so the status bar always has a clean ground.
  //
  // Declared ABOVE the loading early-return: hooks must run on every render
  // in the same order, and behind that return they ran only sometimes —
  // "Rendered more hooks than during the previous render".
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => { scrollY.value = e.contentOffset.y; });
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 48], [0, 1], Extrapolation.CLAMP),
  }));

  if (loading || !prof) return (
    <View style={s.root}>
      <Stars />
      <View style={{ paddingTop: 72, alignItems: 'center' }}>
        <Skeleton width={96} height={96} radius={48} />
        <Skeleton width={150} height={20} radius={8} style={{ marginTop: 16 }} />
        <Skeleton width={110} height={13} radius={6} style={{ marginTop: 10 }} />
        <Skeleton width={Dimensions.get('window').width - 32} height={72} radius={16} style={{ marginTop: 22 }} />
      </View>
      <View style={{ marginTop: 26 }}><JournalSkeleton count={3} /></View>
    </View>
  );

  return (
    <View style={s.root}>
      <Stars />

      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: tabBarReserve }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => refresh(true)} tintColor="#a78bfa" />}
      >
        {/* ── Cover ── */}
        <View style={s.cover}>
          <LinearGradient colors={cover} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <LinearGradient colors={['transparent', 'rgba(8,7,14,0.4)', '#08070e']} style={StyleSheet.absoluteFill} />
        </View>

        {/* ── Avatar ── */}
        <View style={s.avatarWrap}>
          <LinearGradient colors={['#a855f7', '#ec4899']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.avatarRing}>
            <View style={s.avatarInner}>
              <FastImage
                source={{ uri: user?.avatar_url || `https://api.dicebear.com/7.x/thumbs/png?seed=${user?.username}` }}
                style={s.avatar}
              />
            </View>
          </LinearGradient>
        </View>

        {/* ── Name + handle + zodiac ── */}
        <Text style={s.name}>{user?.full_name || user?.username}</Text>
        <Text style={s.handle}>@{user?.username || 'you'}</Text>
        {zodiac && <Text style={s.zodiac}>{zodiac.emoji} {zodiac.sign} · Hallune dreamer{user?.country ? ` · ${user.country}` : ''}</Text>}

        {/* ── Followers / Following — compact, tappable ── */}
        <View style={s.followLine}>
          <TouchableOpacity activeOpacity={0.7} disabled={!followUsername} hitSlop={{ top: 8, bottom: 8, left: 8, right: 6 }} onPress={() => { haptics.light(); navigation.navigate('FollowList', { username: followUsername, tab: 'followers' }); }}>
            <Text style={s.followWord}><Text style={s.followCount}>{(user?.followers ?? 0).toLocaleString()}</Text>  {(user?.followers ?? 0) === 1 ? 'Follower' : 'Followers'}</Text>
          </TouchableOpacity>
          <View style={s.followDot} />
          <TouchableOpacity activeOpacity={0.7} disabled={!followUsername} hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }} onPress={() => { haptics.light(); navigation.navigate('FollowList', { username: followUsername, tab: 'following' }); }}>
            <Text style={s.followWord}><Text style={s.followCount}>{(user?.following ?? 0).toLocaleString()}</Text>  Following</Text>
          </TouchableOpacity>
        </View>

        {/* ── Stats ── */}
        <View style={s.statsCard}>
          <View style={s.statItem}>
            <Text style={s.statVal}>{dreams.length}</Text>
            <Text style={s.statLbl}>DREAMS</Text>
          </View>
          <View style={s.statDivider} />
          <View style={s.statItem}>
            <Text style={s.statVal}>{totalLikes.toLocaleString()}</Text>
            <Text style={s.statLbl}>LIKES</Text>
          </View>
          <View style={s.statDivider} />
          {/* The streak was computed and returned by the API all along, and
              shown nowhere. Gold while it is running, muted at zero, so a live
              streak is something you can see yourself keeping. */}
          <View style={s.statItem}>
            <Text style={[s.statVal, streak > 0 && s.statValStreak]}>
              {streak > 0 ? streak + ' ' + FIRE : '0'}
            </Text>
            <Text style={s.statLbl}>DAY STREAK</Text>
          </View>
        </View>

        {/* ── Edit + Share ── */}
        <View style={s.btnRow}>
          <TouchableOpacity style={s.editBtn} onPress={() => { haptics.light(); navigation.navigate('EditProfile'); }} activeOpacity={0.85}>
            <LinearGradient colors={['#a855f7', '#9333ea']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.editGrad}>
              <Ionicons name="create-outline" size={16} color="#fff" />
              <Text style={s.editBtnTxt}>Edit Profile</Text>
            </LinearGradient>
          </TouchableOpacity>
          <TouchableOpacity style={s.iconSquare} activeOpacity={0.8} onPress={async () => {
            haptics.light();
            const uname = user?.username;
            if (!uname) return;
            try {
              await Share.share({
                message: `Follow @${uname}'s dreams on Hallune\nhttps://hallune.pravshi.com/u/${uname}`,
              });
            } catch (_) { /* user cancelled or share unavailable */ }
          }}>
            <Ionicons name="share-social-outline" size={19} color="#fff" />
          </TouchableOpacity>
        </View>

        {/* ── Dream journal ── */}
        <View style={s.rule} />
        <View style={s.sectionRow}>
          <Text style={s.sectionLabel}>DREAM JOURNAL</Text>
          <Text style={s.sectionCount}>{shown.length} {shown.length === 1 ? 'entry' : 'entries'}</Text>
        </View>

        {/* Public / Private filter */}
        <View style={s.filterRow}>
          {[['all', 'All', dreams.length], ['public', 'Public', pubCount], ['private', 'Private', dreams.length - pubCount]].map(([k, label, n]) => (
            <TouchableOpacity key={k} style={[s.filterPill, filter === k && s.filterPillOn]} onPress={() => { haptics.select(); setFilter(k); }} activeOpacity={0.8}>
              {k === 'private' ? <Ionicons name="lock-closed" size={11} color={filter === k ? '#fff' : '#8b8499'} /> : k === 'public' ? <Ionicons name="earth" size={11} color={filter === k ? '#fff' : '#8b8499'} /> : null}
              <Text style={[s.filterTxt, filter === k && s.filterTxtOn]}>{label} {n}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {shown.length === 0 ? (
          <View style={s.emptyGrid}>
            <Ionicons name="moon-outline" size={46} color="rgba(167,139,250,0.35)" />
            <Text style={s.emptyTxt}>No dreams yet</Text>
            <Text style={s.emptySub}>Record your first dream to begin your journal</Text>
            <TouchableOpacity style={s.recordBtn} onPress={() => { haptics.medium(); navigation.navigate('Record'); }} activeOpacity={0.85}>
              <LinearGradient colors={['#a855f7', '#ec4899']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.recordBtnGrad}>
                <Ionicons name="mic" size={18} color="#fff" />
                <Text style={s.recordBtnTxt}>Record a Dream</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        ) : (
          <DreamCalendar dreams={shown} onPress={openPost} onDelete={handleDelete} />
        )}
      </Animated.ScrollView>

      {/* Floating top actions over the cover */}
      <Animated.View style={[s.statusScrim, scrimStyle]} pointerEvents="none" />

      <View style={s.topActions}>
        <TouchableOpacity onPress={() => { haptics.light(); navigation.navigate('CoinStore'); }} style={s.coinsPill} activeOpacity={0.85}>
          <MaterialCommunityIcons name="circle-multiple-outline" size={14} color="#fbbf24" />
          <Text style={s.coinsTxt}>{coins == null ? '—' : coins.toLocaleString()}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => { haptics.light(); setUnread(0); navigation.navigate('Notifications'); }} style={s.topBtn} activeOpacity={0.8}>
          <Ionicons name="notifications-outline" size={21} color="#fff" />
          {unread > 0 && (
            <View style={s.bellBadge}><Text style={s.bellBadgeTxt}>{unread > 9 ? '9+' : unread}</Text></View>
          )}
        </TouchableOpacity>
        <TouchableOpacity onPress={() => { haptics.light(); navigation.navigate('Saved'); }} style={s.topBtn} activeOpacity={0.8}>
          <Ionicons name="bookmark-outline" size={21} color="#fff" />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => { haptics.light(); navigation.navigate('Settings'); }} style={s.topBtn} activeOpacity={0.8}>
          <Ionicons name="settings-outline" size={21} color="#fff" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#08070e' },
  loading: { flex: 1, backgroundColor: '#08070e', alignItems: 'center', justifyContent: 'center' },

  cover: { height: 168, width: '100%' },

  avatarWrap: { alignItems: 'center', marginTop: -54 },
  avatarRing: { width: 108, height: 108, borderRadius: 54, padding: 3, shadowColor: '#a855f7', shadowOpacity: 0.6, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 12 },
  avatarInner: { width: '100%', height: '100%', borderRadius: 51, overflow: 'hidden', borderWidth: 3, borderColor: '#08070e' },
  avatar: { width: '100%', height: '100%' },

  name: { fontFamily: SERIF, fontSize: 28, color: '#fbfaff', textAlign: 'center', marginTop: 14, fontWeight: Platform.OS === 'ios' ? '600' : 'normal' },
  handle: { color: '#8b8499', fontSize: 14, textAlign: 'center', marginTop: 4 },
  zodiac: { color: '#b8b2c8', fontSize: 13, textAlign: 'center', marginTop: 10 },
  followLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 12 },
  followWord: { color: '#8b8499', fontSize: 13 },
  followCount: { color: '#fff', fontSize: 14, fontWeight: '800' },
  followDot: { width: 3, height: 3, borderRadius: 2, backgroundColor: '#5a5470' },

  statsCard: {
    flexDirection: 'row', alignItems: 'center',
    marginHorizontal: 22, marginTop: 22,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 18, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
    paddingVertical: 16,
  },
  statItem: { flex: 1, alignItems: 'center' },
  statDivider: { width: 1, height: 30, backgroundColor: 'rgba(255,255,255,0.09)' },
  statVal: { color: '#fbfaff', fontSize: 21, fontWeight: '900' },
  statValStreak: { color: '#fbbf24' },
  statLbl: { color: '#8b8499', fontSize: 10, fontWeight: '700', letterSpacing: 1.2, marginTop: 5 },

  btnRow: { flexDirection: 'row', paddingHorizontal: 22, gap: 10, marginTop: 16 },
  editBtn: { flex: 1, borderRadius: 14, overflow: 'hidden', shadowColor: '#7c3aed', shadowOpacity: 0.45, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8 },
  editGrad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 13 },
  editBtnTxt: { color: '#fff', fontSize: 15, fontWeight: '800' },
  iconSquare: { width: 52, backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },

  rule: { height: 1, backgroundColor: 'rgba(255,255,255,0.08)', marginHorizontal: 22, marginTop: 26, marginBottom: 18 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, marginBottom: 14 },
  sectionLabel: { color: '#a78bfa', fontSize: 11, fontWeight: '700', letterSpacing: 2.5 },
  sectionCount: { color: '#8b8499', fontSize: 12 },
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 14 },
  filterPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 50, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  filterPillOn: { backgroundColor: 'rgba(139,92,246,0.28)', borderColor: 'rgba(139,92,246,0.6)' },
  filterTxt: { color: '#8b8499', fontSize: 12, fontWeight: '700' },
  filterTxtOn: { color: '#fff' },

  journal: { paddingHorizontal: 14 },
  emptyGrid: { alignItems: 'center', paddingVertical: 44, paddingHorizontal: 32 },
  emptyTxt: { color: '#fbfaff', fontSize: fontSize.lg, fontWeight: '800', marginTop: 16 },
  emptySub: { color: '#8b8499', fontSize: fontSize.sm, marginTop: 7, marginBottom: 24, textAlign: 'center' },
  recordBtn: { borderRadius: 999, overflow: 'hidden', shadowColor: '#a855f7', shadowOpacity: 0.5, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8 },
  recordBtnGrad: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 26, paddingVertical: 14 },
  recordBtnTxt: { color: '#fff', fontSize: fontSize.md, fontWeight: '800' },

  statusScrim: { position: 'absolute', top: 0, left: 0, right: 0, height: STATUS_TOP, backgroundColor: '#08070e' },
  topActions: { position: 'absolute', top: STATUS_TOP + 6, right: 14, flexDirection: 'row', gap: 8 },
  topBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
  coinsPill: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 40, paddingHorizontal: 12, borderRadius: 20, backgroundColor: 'rgba(245,158,11,0.22)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.5)' },
  coinsTxt: { color: '#fde68a', fontSize: 14, fontWeight: '900' },
  bellBadge: { position: 'absolute', top: 4, right: 4, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: '#ec4899', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 1.5, borderColor: '#1a1030' },
  bellBadgeTxt: { color: '#fff', fontSize: 9, fontWeight: '900' },
});
