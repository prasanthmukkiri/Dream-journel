import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, RefreshControl, StatusBar, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import PostCard from '../components/PostCard';
import ErrorRetry from '../components/ErrorRetry';
import { colors } from '../utils/theme';
import haptics from '../utils/haptics';
import { fetchSavedPosts } from '../services/api';
import { onPostDeleted } from '../utils/postEvents';

// The user's bookmarked posts. Uses the same PostCard as the feed.
export default function SavedScreen({ navigation }) {
  const [posts, setPosts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(async (viaPull = false) => {
    if (viaPull) setRefreshing(true);
    setError(false);
    try {
      const { data } = await fetchSavedPosts();
      setPosts(data.posts || []);
    } catch (_) {
      setError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  // Reload when returning to the screen (a post may have been un-saved elsewhere).
  useEffect(() => navigation.addListener('focus', () => load()), [navigation, load]);
  // Drop a post if it's deleted anywhere.
  useEffect(() => onPostDeleted((id) => setPosts((p) => (p ? p.filter((x) => x.id !== id) : p))), []);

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
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor="#a855f7" />}
          ListEmptyComponent={error
            ? <ErrorRetry onRetry={() => load()} />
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
