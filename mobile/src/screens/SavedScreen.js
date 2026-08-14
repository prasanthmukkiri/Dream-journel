import React, { useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, RefreshControl, StatusBar, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import PostCard from '../components/PostCard';
import ErrorRetry from '../components/ErrorRetry';
import { colors } from '../utils/theme';
import haptics from '../utils/haptics';
import { fetchSavedPosts } from '../services/api';
import { onPostDeleted, onPostUpdated } from '../utils/postEvents';
import useCachedData from '../hooks/useCachedData';

// The user's bookmarked posts. Uses the same PostCard as the feed.
export default function SavedScreen({ navigation }) {
  // Stale-while-revalidate: the last saved list renders instantly (even after an
  // app restart) while a fresh copy loads in the background.
  const { data: posts, loading, refreshing, error, refresh, setData } = useCachedData(
    'saved',
    async () => { const { data } = await fetchSavedPosts(); return data.posts || []; }
  );

  // Reload when returning to the screen (a post may have been un-saved elsewhere).
  useEffect(() => navigation.addListener('focus', () => refresh()), [navigation, refresh]);
  // Drop a post if it's deleted anywhere.
  useEffect(() => onPostDeleted((id) => setData((p) => (p ? p.filter((x) => x.id !== id) : p))), [setData]);
  // Apply an edit made elsewhere so a saved card doesn't keep the old title.
  useEffect(() => onPostUpdated((patch) => setData((p) => (p ? p.map((x) => (x.id === patch.id ? { ...x, ...patch } : x)) : p))), [setData]);

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <LinearGradient colors={['#15032b', 'transparent']} style={s.header}>
        <View style={s.headerRow}>
          <TouchableOpacity onPress={() => { haptics.light(); navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs'); }} style={s.backBtn} activeOpacity={0.8}>
            <Ionicons name="chevron-back" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Saved</Text>
          <View style={{ width: 38 }} />
        </View>
      </LinearGradient>

      {loading && !posts ? (
        <View style={s.center}><ActivityIndicator color={colors.glow} size="large" /></View>
      ) : (
        <FlatList
          data={posts || []}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, flexGrow: 1 }}
          renderItem={({ item }) => (
            <PostCard
              post={item}
              onPress={() => navigation.navigate('PostDetail', { postId: item.id, post: item })}
              onAuthorPress={(u) => navigation.navigate('UserProfile', { username: u })}
            />
          )}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => refresh(true)} tintColor="#a855f7" />}
          ListEmptyComponent={error
            ? <ErrorRetry onRetry={() => refresh()} />
            : <View style={s.center}><Ionicons name="bookmark-outline" size={44} color={colors.muted} /><Text style={s.empty}>No saved dreams yet.</Text><Text style={s.emptyDim}>Tap “Save” on any post to keep it here.</Text></View>}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { paddingTop: Platform.OS === 'ios' ? 56 : 42, paddingBottom: 10, paddingHorizontal: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '900', letterSpacing: 0.3 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingTop: 80 },
  empty: { color: colors.text, fontSize: 15, fontWeight: '700', marginTop: 6 },
  emptyDim: { color: colors.subtitle, fontSize: 13 },
});
