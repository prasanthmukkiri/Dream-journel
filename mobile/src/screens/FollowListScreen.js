import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Platform, StatusBar } from 'react-native';
import { Image as FastImage } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { getFollowers, getFollowing } from '../services/api';
import { colors } from '../utils/theme';
import Stars from '../components/Stars';
import ErrorRetry from '../components/ErrorRetry';
import haptics from '../utils/haptics';

const TOP = (Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 52) + 6;
const avatarFor = (u) => u?.avatar_url || `https://api.dicebear.com/7.x/thumbs/png?seed=${u?.username || 'x'}`;

export default function FollowListScreen({ route, navigation }) {
  const { username, tab: initialTab = 'followers' } = route.params || {};
  const [tab, setTab] = useState(initialTab);
  const [lists, setLists] = useState({ followers: null, following: null }); // null = not loaded
  const [loading, setLoading] = useState(true);
  // A failed request used to be stored as an empty array, so a network error
  // rendered as "No followers yet" — indistinguishable from actually having
  // none, and impossible to retry. Track the failure separately.
  const [failed, setFailed] = useState({ followers: false, following: false });

  const loadTab = useCallback(async (which) => {
    setLoading(true);
    setFailed((f) => ({ ...f, [which]: false }));
    try {
      const { data } = which === 'followers' ? await getFollowers(username) : await getFollowing(username);
      setLists((l) => ({ ...l, [which]: data.users || [] }));
    } catch (_) {
      setFailed((f) => ({ ...f, [which]: true }));
      setLists((l) => ({ ...l, [which]: [] }));
    } finally { setLoading(false); }
  }, [username]);

  useEffect(() => { if (lists[tab] === null) loadTab(tab); else setLoading(false); }, [tab, lists, loadTab]);

  const data = lists[tab] || [];

  return (
    <View style={s.container}>
      <Stars />
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.back}><Ionicons name="arrow-back" size={23} color={colors.text} /></TouchableOpacity>
        <Text style={s.title}>@{username}</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={s.tabs}>
        {['followers', 'following'].map((k) => (
          <TouchableOpacity key={k} style={[s.tab, tab === k && s.tabOn]} onPress={() => { haptics.select(); setTab(k); }} activeOpacity={0.8}>
            <Text style={[s.tabTxt, tab === k && s.tabTxtOn]}>{k === 'followers' ? 'Followers' : 'Following'}</Text>
            <View style={[s.tabBar, tab === k && s.tabBarOn]} />
          </TouchableOpacity>
        ))}
      </View>

      <FlatList
        data={data}
        keyExtractor={(u) => u.id}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, flexGrow: 1 }}
        renderItem={({ item }) => (
          <TouchableOpacity style={s.row} activeOpacity={0.8} onPress={() => navigation.push('UserProfile', { username: item.username })}>
            <FastImage source={{ uri: avatarFor(item) }} style={s.avatar} />
            <View style={{ flex: 1 }}>
              <Text style={s.name}>@{item.username}</Text>
              {item.full_name ? <Text style={s.full} numberOfLines={1}>{item.full_name}</Text> : null}
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </TouchableOpacity>
        )}
        ListEmptyComponent={loading ? null : failed[tab] ? (
          <ErrorRetry onRetry={() => loadTab(tab)} />
        ) : (
          <View style={s.empty}>
            <View style={s.emptyIcon}><Ionicons name={tab === 'followers' ? 'people-outline' : 'person-add-outline'} size={40} color="#8b5cf6" /></View>
            <Text style={s.emptyTxt}>{tab === 'followers' ? 'No followers yet' : 'Not following anyone yet'}</Text>
          </View>
        )}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingTop: TOP, paddingHorizontal: 14, paddingBottom: 8 },
  back: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: colors.text, fontSize: 17, fontWeight: '800', textAlign: 'center' },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.hairline || 'rgba(255,255,255,0.08)' },
  tab: { flex: 1, alignItems: 'center', paddingTop: 10 },
  tabTxt: { color: colors.subtitle, fontSize: 14, fontWeight: '700', paddingBottom: 9 },
  tabTxtOn: { color: '#fff' },
  tabBar: { height: 2.5, width: '55%', borderRadius: 2, backgroundColor: 'transparent' },
  tabBarOn: { backgroundColor: '#a855f7' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  avatar: { width: 46, height: 46, borderRadius: 23, borderWidth: 1.5, borderColor: 'rgba(139,92,246,0.3)' },
  name: { color: colors.text, fontSize: 15, fontWeight: '800' },
  full: { color: colors.subtitle, fontSize: 13, marginTop: 1 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(245,158,11,0.13)', borderRadius: 20, paddingHorizontal: 9, paddingVertical: 4 },
  streakTxt: { color: '#f59e0b', fontSize: 12, fontWeight: '800' },
  empty: { alignItems: 'center', paddingTop: 80 },
  emptyIcon: { width: 78, height: 78, borderRadius: 39, backgroundColor: 'rgba(139,92,246,0.12)', alignItems: 'center', justifyContent: 'center', marginBottom: 16, borderWidth: 1, borderColor: 'rgba(139,92,246,0.25)' },
  emptyTxt: { color: colors.subtitle, fontSize: 14 },
});
