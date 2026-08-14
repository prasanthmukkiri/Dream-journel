import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl, StatusBar, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Animated from 'react-native-reanimated';
import PostCard from '../components/PostCard';
import ErrorRetry from '../components/ErrorRetry';
import { FeedSkeleton } from '../components/Skeleton';
import CoinsBadge from '../components/CoinsBadge';
import TopDreamsShowcase from '../components/TopDreamsShowcase';
import Rise, { useFloat } from '../components/Rise';
import { fetchFeed, getForYouFeed } from '../services/api';
import { colors, fonts } from '../utils/theme';
import haptics from '../utils/haptics';
import { onPostDeleted, onPostUpdated } from '../utils/postEvents';
import useCachedData from '../hooks/useCachedData';

// Two tabs only: Feed (personalized "For You", default) and Top (curated showcase).
const SORTS = [['foryou', 'Feed', 'compass'], ['top', 'Top', 'trophy']];

// First-run / empty feed — the mobile echo of web's .feed-empty: a slowly
// floating moon, a Fraunces invitation, and a single clear next step.
function FeedEmpty({ navigation }) {
  const floatStyle = useFloat(7, 3600);
  return (
    <Rise style={s.emptyWrap}>
      <Animated.Text style={[s.emptyMoon, floatStyle]}>🌙</Animated.Text>
      <Text style={s.emptyTitle}>The night is young.</Text>
      <Text style={s.emptySub}>No dreams here yet. Record your first — watch it come to life with AI, and find the dreamers who share it.</Text>
      <TouchableOpacity style={s.emptyCta} activeOpacity={0.85} onPress={() => navigation.navigate('CreatePost')}>
        <LinearGradient colors={['#7c3aed', '#ec4899']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.emptyCtaGrad}>
          <Text style={s.emptyCtaTxt}>🎙  Record your first dream</Text>
        </LinearGradient>
      </TouchableOpacity>
    </Rise>
  );
}

export default function RedditFeedScreen({ navigation, route }) {
  const [sort, setSort] = useState('foryou');
  const [pinned, setPinned] = useState(null); // a just-created post, pinned on top this session
  const [loadingMore, setLoadingMore] = useState(false);
  const [topKey, setTopKey] = useState(0); // bump to remount (refetch) the Top-Dreams showcase

  // Last-seen feed renders instantly (even after an app restart) while a
  // background fetch replaces it.
  const { data: feed, loading, refreshing, error, refresh, setData } = useCachedData(
    `feed:${sort}`,
    async () => {
      if (sort === 'foryou') {
        const { data } = await getForYouFeed();
        return { posts: data.posts || [], cursor: 0, hasMore: !!data.hasMore, cold: !!data.cold };
      }
      const { data } = await fetchFeed(sort, 0);
      return { posts: data.posts || [], cursor: data.nextCursor ?? 0, hasMore: data.nextCursor != null };
    }
  );
  const posts = feed?.posts || [];

  // A post just created in the composer arrives here as a param: pin it to the
  // top for this session (even if it's private or wouldn't sort to the top yet)
  // and refresh the rest of the feed.
  useEffect(() => {
    const np = route.params?.newPost;
    if (!np) return;
    setPinned(np);
    refresh();
    navigation.setParams({ newPost: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params?.newPost]);

  // Drop a post everywhere the instant it's deleted (e.g. from PostDetail).
  useEffect(() => onPostDeleted((id) => {
    setData((prev) => prev && { ...prev, posts: prev.posts.filter((x) => x.id !== id) });
    setPinned((pp) => (pp && pp.id === id ? null : pp));
  }), [setData]);

  // Apply an edit made in PostDetail without refetching the whole feed.
  useEffect(() => onPostUpdated((patch) => {
    setData((prev) => prev && { ...prev, posts: prev.posts.map((x) => (x.id === patch.id ? { ...x, ...patch } : x)) });
    setPinned((pp) => (pp && pp.id === patch.id ? { ...pp, ...patch } : pp));
  }), [setData]);

  // Pinned-on-top list (deduped so the feed copy doesn't show twice).
  const data = pinned ? [pinned, ...posts.filter((p) => p.id !== pinned.id)] : posts;

  const loadMore = useCallback(async () => {
    if (loadingMore || loading || !feed?.hasMore) return;
    setLoadingMore(true);
    try {
      if (sort === 'foryou') {
        // For You paginates by re-fetching: the server marks shown dreams seen
        // and returns the next batch (recycling the catalogue once you've seen it
        // all, so the feed never dead-ends). Each page is already distinct from
        // the last, so we append it directly — deduping only WITHIN the incoming
        // batch — which lets a dream re-surface a full cycle later (composite
        // keys handle the repeat) without an empty-append spinner loop.
        const { data } = await getForYouFeed();
        setData((prev) => {
          if (!prev) return prev;
          const seen = new Set();
          const batch = (data.posts || []).filter((p) => !seen.has(p.id) && seen.add(p.id));
          return { ...prev, posts: [...prev.posts, ...batch], hasMore: !!data.hasMore };
        });
      } else {
        const { data } = await fetchFeed(sort, feed.cursor);
        setData((prev) => prev && {
          posts: [...prev.posts, ...(data.posts || [])],
          cursor: data.nextCursor ?? prev.cursor,
          hasMore: data.nextCursor != null,
        });
      }
    } catch (_) {} finally { setLoadingMore(false); }
  }, [loadingMore, loading, feed, sort, setData]);

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <LinearGradient colors={['#15032b', 'transparent']} style={s.header}>
        <View style={s.brandRow}>
          <Text style={s.brand}>Hallune</Text>
          <View style={s.brandRight}>
            <CoinsBadge />
            <TouchableOpacity onPress={() => { haptics.light(); navigation.navigate('Search'); }} style={s.searchBtn} activeOpacity={0.8}>
              <Ionicons name="search" size={20} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>
        <View style={s.sortRow}>
          {SORTS.map(([k, label, icon]) => {
            const active = sort === k;
            return (
              <TouchableOpacity key={k} style={[s.sortTab, active && s.sortTabActive]} onPress={() => { haptics.select(); setPinned(null); setSort(k); }} activeOpacity={0.8}>
                <Ionicons name={active ? icon : `${icon}-outline`} size={14} color={active ? '#fff' : colors.subtitle} />
                <Text style={[s.sortTxt, active && s.sortTxtActive]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </LinearGradient>

      {sort === 'top' ? (
        // Top tab is the curated Top-Dreams showcase ONLY — no regular post list.
        <ScrollView
          contentContainerStyle={{ paddingTop: 8, paddingBottom: 90, flexGrow: 1 }}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={false} onRefresh={() => setTopKey((k) => k + 1)} tintColor="#a855f7" />}
        >
          <TopDreamsShowcase
            key={topKey}
            onPressPost={(post) => navigation.navigate('PostDetail', { postId: post.id, post })}
            onSeeAll={() => navigation.navigate('TopDreams')}
          />
        </ScrollView>
      ) : loading ? (
        <FeedSkeleton />
      ) : (
        <FlatList
          data={data}
          keyExtractor={(p, i) => `${p.id}:${i}`}
          contentContainerStyle={{ paddingTop: 8, paddingBottom: 90, flexGrow: 1 }}
          renderItem={({ item }) => <PostCard post={item} onPress={() => navigation.navigate('PostDetail', { postId: item.id, post: item })} onAuthorPress={(u) => navigation.navigate('UserProfile', { username: u })} onSymbolPress={(sym) => navigation.navigate('Search', { q: sym })} />}
          ListHeaderComponent={sort === 'foryou' && feed?.cold && data.length ? (
            <View style={s.foryouNote}>
              <Text style={s.foryouNoteTxt}>✨ Fresh dreams picked for you — keep exploring and this feed learns what you love.</Text>
            </View>
          ) : null}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setPinned(null); refresh(true); }} tintColor="#a855f7" />}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          ListFooterComponent={loadingMore ? <ActivityIndicator color="#a855f7" style={{ marginVertical: 18 }} /> : null}
          ListEmptyComponent={error
            ? <ErrorRetry onRetry={() => refresh()} />
            : <FeedEmpty navigation={navigation} />}
        />
      )}

      {/* Create FAB */}
      <TouchableOpacity style={s.fab} onPress={() => navigation.navigate('CreatePost')} activeOpacity={0.85}>
        <LinearGradient colors={['#a855f7', '#ec4899']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.fabGrad}>
          <Ionicons name="add" size={30} color="#fff" />
        </LinearGradient>
      </TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { paddingTop: Platform.OS === 'ios' ? 56 : 42, paddingBottom: 12, paddingHorizontal: 16 },
  brandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  brandRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brand: { fontFamily: fonts.display, color: colors.magenta, fontSize: 25, letterSpacing: 0.3 },
  searchBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  sortRow: { flexDirection: 'row', gap: 8 },
  sortTab: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 50, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  sortTabActive: { backgroundColor: 'rgba(139,92,246,0.28)', borderColor: colors.borderBright },
  sortTxt: { color: colors.subtitle, fontSize: 13, fontWeight: '700' },
  sortTxtActive: { color: '#fff' },
  foryouNote: { marginHorizontal: 12, marginBottom: 8, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  foryouNoteTxt: { color: colors.subtitle, fontSize: 13, fontWeight: '600', lineHeight: 18 },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 34, paddingTop: 40 },
  emptyMoon: { fontSize: 62, marginBottom: 14, textShadowColor: 'rgba(168,85,247,0.55)', textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 30 },
  emptyTitle: { fontFamily: fonts.display, color: colors.text, fontSize: 27, letterSpacing: -0.3, textAlign: 'center' },
  emptySub: { color: colors.subtitle, fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 10, marginBottom: 24 },
  emptyCta: { borderRadius: 50, overflow: 'hidden', shadowColor: '#a855f7', shadowOpacity: 0.5, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 9 },
  emptyCtaGrad: { paddingVertical: 15, paddingHorizontal: 26, alignItems: 'center', justifyContent: 'center' },
  emptyCtaTxt: { color: '#fff', fontSize: 15, fontWeight: '800', letterSpacing: 0.2 },
  fab: { position: 'absolute', right: 18, bottom: 24, borderRadius: 30, overflow: 'hidden', shadowColor: '#a855f7', shadowOpacity: 0.6, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 10 },
  fabGrad: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
});
