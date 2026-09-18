import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, Dimensions, RefreshControl,
  Platform, StatusBar,
} from 'react-native';
import { Image as FastImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getProfile, followUser, getFollowStatus } from '../services/api';
import Stars from '../components/Stars';
import DreamCalendar from '../components/DreamCalendar';
import { colors, fontSize, fonts } from '../utils/theme';
import haptics from '../utils/haptics';

// Written as a code point so the source file stays plain ASCII.
const FIRE = String.fromCodePoint(0x1F525);

const { width } = Dimensions.get('window');
const SERIF = fonts.display; // Fraunces — shared display serif with web
const STATUS_TOP = Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 52;
const GAP = 6;
const TILE = (width - 32 - GAP * 2) / 3;

// Deterministic cover gradient per user so every profile feels distinct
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

const DreamTile = ({ item, size, onPress }) => (
  <TouchableOpacity style={[g.tile, { width: size, height: size }]} onPress={() => { haptics.light(); onPress(item); }} activeOpacity={0.85}>
    <FastImage
      source={{ uri: item.image_url || `https://api.dicebear.com/7.x/shapes/png?seed=${item.id}` }}
      style={g.tileImg}
      contentFit="cover"
    />
    <LinearGradient colors={['transparent', 'rgba(0,0,0,0.72)']} style={g.tileGrad} />
    <View style={g.tileStats}>
      <Ionicons name="heart" size={11} color="#ec4899" />
      <Text style={g.tileStatTxt}>{item.like_count || 0}</Text>
    </View>
  </TouchableOpacity>
);

const g = StyleSheet.create({
  tile: { borderRadius: 14, overflow: 'hidden', backgroundColor: '#15102a' },
  tileImg: { width: '100%', height: '100%' },
  tileGrad: { ...StyleSheet.absoluteFillObject },
  tileStats: { position: 'absolute', bottom: 7, left: 8, flexDirection: 'row', alignItems: 'center', gap: 4 },
  tileStatTxt: { color: '#fff', fontSize: 11, fontWeight: '800' },
});

export default function UserProfileScreen({ route, navigation }) {
  const { username } = route.params;
  const [user, setUser] = useState(null);
  const [dreams, setDreams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [following, setFollowing] = useState(false);
  const [me, setMe] = useState(null);
  const [gridW, setGridW] = useState(0); // measured grid width (works on web, not just native)

  useEffect(() => { AsyncStorage.getItem('user').then((r) => r && setMe(JSON.parse(r))).catch(() => {}); }, []);

  // Tapping your OWN name anywhere should open your full Profile tab (settings +
  // public/private journal), not this public view.
  const ownProfile = !!me && !!me.username && !!username && me.username.toLowerCase() === username.toLowerCase();
  useEffect(() => {
    if (ownProfile) navigation.navigate('MainTabs', { screen: 'Profile' });
  }, [ownProfile, navigation]);

  const load = useCallback(async () => {
    try {
      const { data } = await getProfile(username);
      setUser(data.user);
      setDreams(data.dreams || []);
      getFollowStatus(username).then(r => setFollowing(!!r.data.following)).catch(() => {});
    } catch (_) {}
    finally { setLoading(false); setRefreshing(false); }
  }, [username]);

  useEffect(() => { load(); }, [load]);

  const totalLikes = dreams.reduce((s, d) => s + (d.like_count || 0), 0);
  const streak = Number(user?.dream_streak) || 0;
  // Tile size from the real container width (Dimensions.get('window') returns the
  // whole browser on web, which blew the tiles up — see the giant-image bug).
  const tileSize = gridW > 0 ? Math.floor((gridW - 32 - GAP * 2) / 3) : 110;
  const cover = coverFor(user?.username || username);
  const isSelf = !!me && ((user?.id && me.id === user.id) || me.username === (user?.username || username));

  const toggleFollow = async () => {
    if (!user?.id) return;
    haptics.medium();
    const optimistic = !following;
    setFollowing(optimistic);
    try {
      const { data } = await followUser(user.id);
      setFollowing(!!data.following);
    } catch (_) {
      setFollowing(!optimistic); // revert on failure
    }
  };

  if (loading || ownProfile) return (
    <View style={s.loading}>
      <Stars />
      <ActivityIndicator color="#a78bfa" size="large" />
    </View>
  );

  return (
    <View style={s.root}>
      <Stars />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 130 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor="#a78bfa" />}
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
                source={{ uri: user?.avatar_url || `https://api.dicebear.com/7.x/thumbs/png?seed=${username}` }}
                style={s.avatar}
              />
            </View>
          </LinearGradient>
        </View>

        {/* ── Name + handle + bio ── */}
        <Text style={s.name}>{user?.full_name || username}</Text>
        <Text style={s.handle}>@{user?.username || username}</Text>
        {user?.bio ? <Text style={s.bio}>{user.bio}</Text> : null}

        {/* Followers · Following — two separate targets. They used to share one
            TouchableOpacity hardcoded to 'followers', so tapping Following
            opened the wrong list. */}
        <View style={s.followLine}>
          <TouchableOpacity
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 6 }}
            onPress={() => { haptics.light(); navigation.navigate('FollowList', { username: user?.username || username, tab: 'followers' }); }}
          >
            <Text>
              <Text style={s.followNum}>{user?.followers ?? 0}</Text>
              <Text style={s.followLbl}> {(user?.followers ?? 0) === 1 ? 'Follower' : 'Followers'}</Text>
            </Text>
          </TouchableOpacity>
          <Text style={s.followDot}>·</Text>
          <TouchableOpacity
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
            onPress={() => { haptics.light(); navigation.navigate('FollowList', { username: user?.username || username, tab: 'following' }); }}
          >
            <Text>
              <Text style={s.followNum}>{user?.following ?? 0}</Text>
              <Text style={s.followLbl}> Following</Text>
            </Text>
          </TouchableOpacity>
        </View>

        {Array.isArray(user?.links) && user.links.length > 0 && (
          <View style={s.linksRow}>
            {user.links.slice(0, 3).map((l, i) => (
              <View key={i} style={s.linkChip}>
                <Ionicons name="link-outline" size={11} color="#a78bfa" />
                <Text style={s.linkTxt}>{l.label || 'Link'}</Text>
              </View>
            ))}
          </View>
        )}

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
          {/* Same three stats as your own profile — seeing that someone has kept
              a 12-day streak is part of what makes the number worth keeping. */}
          <View style={s.statItem}>
            <Text style={[s.statVal, streak > 0 && s.statValStreak]}>
              {streak > 0 ? streak + ' ' + FIRE : '0'}
            </Text>
            <Text style={s.statLbl}>DAY STREAK</Text>
          </View>
        </View>

        {/* ── Own profile → Edit; others → Follow + Message ── */}
        <View style={s.btnRow}>
          {isSelf ? (
            <TouchableOpacity style={[s.followBtn, s.followingBtn]} onPress={() => { haptics.light(); navigation.navigate('EditProfile'); }} activeOpacity={0.85}>
              <View style={s.editRow}><Ionicons name="create-outline" size={17} color="#fff" /><Text style={s.followingTxt}>Edit Profile</Text></View>
            </TouchableOpacity>
          ) : (
            <>
              <TouchableOpacity style={[s.followBtn, following && s.followingBtn]} onPress={toggleFollow} activeOpacity={0.85}>
                {following
                  ? <Text style={s.followingTxt}>Following</Text>
                  : <LinearGradient colors={['#a855f7', '#ec4899']} style={s.followGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                      <Ionicons name="add" size={17} color="#fff" />
                      <Text style={s.followTxt}>Follow</Text>
                    </LinearGradient>
                }
              </TouchableOpacity>
              <TouchableOpacity
                style={s.msgBtn}
                activeOpacity={0.8}
                onPress={() => { haptics.light(); navigation.navigate('Chat', { match: { matched_user_id: user?.id, matched_username: user?.username || username, matched_symbols: [] } }); }}
              >
                <Ionicons name="chatbubble-outline" size={19} color="#fff" />
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* ── Dream journal ── */}
        <View style={s.rule} />
        <View style={s.sectionRow}>
          <Text style={s.sectionLabel}>DREAM JOURNAL</Text>
          <Text style={s.sectionCount}>{dreams.length} {dreams.length === 1 ? 'entry' : 'entries'}</Text>
        </View>

        {dreams.length === 0 ? (
          <View style={s.emptyGrid}>
            <Ionicons name="moon-outline" size={42} color="rgba(167,139,250,0.35)" />
            <Text style={s.emptyTxt}>No public dreams yet</Text>
          </View>
        ) : (
          <DreamCalendar dreams={dreams} onPress={(d) => navigation.navigate('PostDetail', { postId: d.id })} />
        )}
      </ScrollView>

      {/* Floating back button over the cover */}
      <TouchableOpacity onPress={() => { haptics.light(); navigation.goBack(); }} style={s.backBtn} activeOpacity={0.8} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
        <Ionicons name="chevron-back" size={24} color="#fff" />
      </TouchableOpacity>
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
  bio: { color: '#b8b2c8', fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 12, paddingHorizontal: 36 },

  linksRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 12 },
  linkChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(139,92,246,0.14)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, borderWidth: 1, borderColor: 'rgba(139,92,246,0.3)' },
  linkTxt: { color: '#c4b5fd', fontSize: 11.5, fontWeight: '600' },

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
  followBtn: { flex: 1, borderRadius: 14, overflow: 'hidden', height: 48, shadowColor: '#a855f7', shadowOpacity: 0.45, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8 },
  followGrad: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  followTxt: { color: '#fff', fontSize: 15, fontWeight: '800' },
  followingBtn: { backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center', shadowOpacity: 0 },
  followingTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
  editRow: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  msgBtn: { width: 52, backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },

  rule: { height: 1, backgroundColor: 'rgba(255,255,255,0.08)', marginHorizontal: 22, marginTop: 26, marginBottom: 18 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, marginBottom: 14 },
  sectionLabel: { color: '#a78bfa', fontSize: 11, fontWeight: '700', letterSpacing: 2.5 },
  sectionCount: { color: '#8b8499', fontSize: 12 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, paddingHorizontal: 16 },
  journalList: { paddingHorizontal: 16 },
  followLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  followNum: { color: '#fff', fontSize: 14, fontWeight: '800' },
  followLbl: { color: '#8b8499', fontSize: 13.5 },
  followDot: { color: '#5a5470', fontSize: 14, marginHorizontal: 10 },
  emptyGrid: { alignItems: 'center', paddingVertical: 54 },
  emptyTxt: { color: '#8b8499', fontSize: 14, marginTop: 14 },

  backBtn: { position: 'absolute', top: STATUS_TOP + 6, left: 14, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
});
