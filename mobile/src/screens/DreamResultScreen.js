import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, Dimensions, Share, StatusBar, Alert, Platform,
} from 'react-native';
import { Image as FastImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Video, ResizeMode } from 'expo-av';
import Animated, {
  useSharedValue, useAnimatedStyle, withRepeat, withTiming, withSequence, Easing,
} from 'react-native-reanimated';
import { getMatches, getDream, likeDream, publishDream, deleteDream } from '../services/api';
import { colors, spacing, fontSize, borderRadius, fonts } from '../utils/theme';
import haptics from '../utils/haptics';

const { width } = Dimensions.get('window');
const STATUS_TOP = Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 52;
const CLIP_W = width - 32;

const fmt = (s) => {
  if (!s) return '0:00';
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toString().padStart(2, '0')}`;
};

export default function DreamResultScreen({ route, navigation }) {
  const { dream, visibility = 'public', onMap = false } = route.params;
  const [matches, setMatches] = useState([]);
  const [liked, setLiked] = useState(dream.liked_by_me || false);
  const [likeCount, setLikeCount] = useState(dream.like_count || 0);
  const [posted, setPosted] = useState(dream.is_public || false);
  const [posting, setPosting] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [videoUrl, setVideoUrl] = useState(dream.video_url || null);

  const isVoice = !!dream.audio_duration;

  // The dream video renders in the background server-side (Stability SVD).
  // Poll for it and swap the still image → playing film once it's ready.
  useEffect(() => {
    if (videoUrl || !dream.id) return;
    let tries = 0;
    const iv = setInterval(async () => {
      tries++;
      try {
        const { data } = await getDream(dream.id);
        if (data?.dream?.video_url) { setVideoUrl(data.dream.video_url); clearInterval(iv); }
      } catch (_) {}
      if (tries >= 24) clearInterval(iv); // ~3 min @ 8s
    }, 8000);
    return () => clearInterval(iv);
  }, [videoUrl, dream.id]);

  // ── "Dream film": slow Ken-Burns drift on the visual + a soft shimmer ──
  const kb = useSharedValue(0);
  const sheen = useSharedValue(0);
  useEffect(() => {
    kb.value = withRepeat(withTiming(1, { duration: 9000, easing: Easing.inOut(Easing.quad) }), -1, true);
    sheen.value = withRepeat(withSequence(
      withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.sin) }),
      withTiming(0, { duration: 2600, easing: Easing.inOut(Easing.sin) })
    ), -1, false);
    loadMatches();
  }, []);

  const kbStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: 1 + kb.value * 0.16 },
      { translateX: -kb.value * 10 },
      { translateY: -kb.value * 7 },
    ],
  }));
  const dotStyle = useAnimatedStyle(() => ({ opacity: 0.4 + sheen.value * 0.6 }));

  const loadMatches = async () => {
    try {
      const { data } = await getMatches();
      setMatches(data.matches.slice(0, 3));
    } catch (_) {}
  };

  const handleLike = async () => {
    haptics.medium();
    try {
      const { data } = await likeDream(dream.id);
      setLiked(data.liked);
      setLikeCount((c) => (data.liked ? c + 1 : c - 1));
    } catch (_) {}
  };

  const handleShare = async () => {
    haptics.light();
    try {
      await Share.share({
        message: `"${dream.title}" — dreamed on Hallune\n\nDownload Hallune and share your dreams: https://hallune.pravshi.com`,
        url: dream.image_url,
      });
    } catch (_) {}
  };

  const handlePost = async () => {
    haptics.medium();
    setPosting(true);
    try {
      const body = { anonymous: visibility === 'anonymous' };
      // Dream Map pin — public + opted-in only; the location is captured now, at publish.
      if (visibility === 'public' && onMap) {
        try { const loc = await require('../utils/location').getLocation(); if (loc) { body.lat = loc.lat; body.lng = loc.lng; } } catch (_) {}
      }
      await publishDream(dream.id, body);
      haptics.success();
      setPosted(true);
    } catch (e) {
      Alert.alert('Could not post', e.response?.data?.error || 'Please try again.');
    } finally { setPosting(false); }
  };

  // Private-intent dreams are already saved to the profile — just leave.
  const handleKeepPrivate = () => {
    haptics.light();
    navigation.navigate('MainTabs', { screen: 'Profile' });
  };

  const handleDiscard = () => {
    haptics.warning();
    Alert.alert('Discard Dream', 'This will permanently delete this dream. Are you sure?', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Discard', style: 'destructive',
        onPress: async () => {
          setDiscarding(true);
          try { await deleteDream(dream.id); } catch (_) {}
          navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs');
        },
      },
    ]);
  };

  const Tag = ({ label, kind }) => (
    <View style={[styles.tag, styles[kind]]}><Text style={styles.tagText}>{label}</Text></View>
  );

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />

      {/* Top bar */}
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => { haptics.light(); navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs'); }} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>{posted ? 'Your Dream' : 'Dream Ready'}</Text>
        <TouchableOpacity onPress={handleShare} style={styles.iconBtn}>
          <Ionicons name="share-social-outline" size={21} color="#fff" />
        </TouchableOpacity>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {/* ── Dream film: real generated video once ready, animated still while it renders ── */}
        <View style={styles.clip}>
          {videoUrl ? (
            <Video
              source={{ uri: videoUrl }}
              style={StyleSheet.absoluteFill}
              resizeMode={ResizeMode.COVER}
              shouldPlay
              isLooping
              isMuted
            />
          ) : (
            <Animated.View style={[StyleSheet.absoluteFill, kbStyle]}>
              {dream.image_url ? (
                <FastImage source={{ uri: dream.image_url, priority: 'high' }} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : (
                <LinearGradient colors={['#3b1d8a', '#7c3aed', '#1a0830']} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
              )}
            </Animated.View>
          )}
          {/* cinematic vignette */}
          <LinearGradient colors={['rgba(7,6,15,0.35)', 'transparent', 'rgba(7,6,15,0.55)']} style={StyleSheet.absoluteFill} pointerEvents="none" />
          {/* film chip */}
          <View style={styles.filmChip}>
            <Animated.View style={[styles.recDot, dotStyle]} />
            <Text style={styles.filmTxt}>
              {videoUrl ? `DREAM FILM${isVoice ? ` · ${fmt(dream.audio_duration)}` : ''}` : 'RENDERING FILM…'}
            </Text>
          </View>
          {/* mood */}
          {dream.mood ? (
            <LinearGradient colors={['#a855f7', '#ec4899']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.moodBadge}>
              <Text style={styles.moodText}>{dream.mood}</Text>
            </LinearGradient>
          ) : null}
        </View>

        {/* ── Title ── */}
        <Text style={styles.title}>{dream.title || 'Untitled Dream'}</Text>

        {/* ── Source: voice→text or written ── */}
        <View style={styles.sourceRow}>
          <Ionicons name={isVoice ? 'mic' : 'create-outline'} size={13} color="#c4b5fd" />
          <Text style={styles.sourceTxt}>
            {isVoice ? 'Transcribed from your voice' : 'Your written dream'}
          </Text>
        </View>

        {/* ── Full transcript ── */}
        <Text style={styles.transcript}>{dream.transcript}</Text>

        {/* ── Symbols / Emotions / Themes ── */}
        {(dream.symbols || []).length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>SYMBOLS</Text>
            <View style={styles.tags}>{dream.symbols.map((s, i) => <Tag key={i} label={s} kind="symbolTag" />)}</View>
          </View>
        )}
        {(dream.emotions || []).length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>EMOTIONS</Text>
            <View style={styles.tags}>{dream.emotions.map((e, i) => <Tag key={i} label={e} kind="emotionTag" />)}</View>
          </View>
        )}
        {(dream.themes || []).length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>THEMES</Text>
            <View style={styles.tags}>{dream.themes.map((t, i) => <Tag key={i} label={t} kind="themeTag" />)}</View>
          </View>
        )}

        {/* ── Like / comment / share ── */}
        <View style={styles.actions}>
          <TouchableOpacity style={[styles.actionBtn, liked && styles.actionBtnLiked]} onPress={handleLike} activeOpacity={0.75}>
            <Ionicons name={liked ? 'heart' : 'heart-outline'} size={20} color={liked ? '#ec4899' : '#fff'} />
            <Text style={[styles.actionText, liked && { color: '#ec4899' }]}>{likeCount}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionBtn} onPress={handleShare} activeOpacity={0.75}>
            <Ionicons name="paper-plane-outline" size={19} color="#fff" />
          </TouchableOpacity>
        </View>

        {/* ── Matches ── */}
        {matches.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>SOULS WHO DREAMED SIMILARLY TONIGHT</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {matches.map((match, i) => (
                <TouchableOpacity
                  key={i}
                  style={styles.matchCard}
                  onPress={() => navigation.push('DreamResult', { dream: { id: match.matched_dream_id, image_url: match.matched_image_url, title: match.matched_title, symbols: match.matched_symbols, transcript: '', username: match.matched_username } })}
                >
                  <FastImage source={{ uri: match.matched_image_url }} style={styles.matchImage} contentFit="cover" />
                  <LinearGradient colors={['transparent', 'rgba(0,0,0,0.8)']} style={StyleSheet.absoluteFillObject} />
                  <Text style={styles.matchUsername}>{match.matched_username}</Text>
                  <Text style={styles.matchSymbols} numberOfLines={1}>{match.matched_symbols?.slice(0, 2).join(' · ')}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}
      </ScrollView>

      {/* ── Post / Discard sticky bar ── */}
      {!posted ? (
        <View style={styles.actionBar}>
          <TouchableOpacity style={styles.discardBtn} onPress={handleDiscard} disabled={discarding} activeOpacity={0.8}>
            {discarding
              ? <ActivityIndicator color="#ef4444" size="small" />
              : <><Ionicons name="trash-outline" size={18} color="#ef4444" /><Text style={styles.discardTxt}>Discard</Text></>}
          </TouchableOpacity>
          {visibility === 'private' ? (
            <TouchableOpacity style={styles.postBtnWrap} onPress={handleKeepPrivate} activeOpacity={0.85}>
              <LinearGradient colors={['#3a3450', '#2a2342']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.postBtn}>
                <Ionicons name="lock-closed" size={18} color="#fff" /><Text style={styles.postTxt}>Keep in Profile</Text>
              </LinearGradient>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.postBtnWrap} onPress={handlePost} disabled={posting} activeOpacity={0.85}>
              <LinearGradient colors={['#a855f7', '#ec4899']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.postBtn}>
                {posting
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <><Ionicons name={visibility === 'anonymous' ? 'glasses' : 'earth'} size={18} color="#fff" /><Text style={styles.postTxt}>{visibility === 'anonymous' ? 'Post Anonymously' : 'Post to Public'}</Text></>}
              </LinearGradient>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <View style={styles.actionBar}>
          <View style={styles.postedRow}>
            <Ionicons name="checkmark-circle" size={20} color="#22c55e" />
            <Text style={styles.postedTxt}>Posted to the feed!</Text>
          </View>
          <TouchableOpacity onPress={() => { haptics.light(); navigation.navigate('MainTabs'); }} style={styles.viewFeedBtn} activeOpacity={0.8}>
            <Text style={styles.viewFeedTxt}>View Feed</Text>
            <Ionicons name="arrow-forward" size={16} color="#a855f7" />
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#08070e' },

  topBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 8, paddingTop: STATUS_TOP + 6, paddingBottom: 10,
  },
  iconBtn: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  topTitle: { color: '#fff', fontSize: fontSize.md, fontWeight: '800' },

  scroll: { paddingHorizontal: 16, paddingBottom: 120 },

  // Dream film
  clip: { width: CLIP_W, height: CLIP_W * 0.62, borderRadius: 20, overflow: 'hidden', backgroundColor: '#15102a', alignSelf: 'center' },
  filmChip: { position: 'absolute', top: 12, left: 12, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6 },
  recDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#ec4899' },
  filmTxt: { color: '#fff', fontSize: 10.5, fontWeight: '800', letterSpacing: 1 },
  moodBadge: { position: 'absolute', bottom: 12, right: 12, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, shadowColor: '#ec4899', shadowOpacity: 0.5, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 4 },
  moodText: { color: '#fff', fontSize: 11, fontWeight: '800', textTransform: 'capitalize' },

  title: { fontFamily: fonts.display, fontSize: 29, color: '#fbfaff', letterSpacing: -0.2, lineHeight: 35, marginTop: 22 },

  sourceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  sourceTxt: { color: '#c4b5fd', fontSize: 12, fontWeight: '600', letterSpacing: 0.3 },

  transcript: { color: '#cfc9df', fontSize: 15.5, lineHeight: 25, marginTop: 16 },

  section: { marginTop: 24 },
  sectionLabel: { color: '#8b7fb0', fontSize: 11, fontWeight: '800', letterSpacing: 2, marginBottom: 10 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { paddingHorizontal: 13, paddingVertical: 7, borderRadius: 999, borderWidth: 1, marginBottom: 4 },
  symbolTag: { backgroundColor: 'rgba(139,92,246,0.16)', borderColor: 'rgba(139,92,246,0.4)' },
  emotionTag: { backgroundColor: 'rgba(236,72,153,0.14)', borderColor: 'rgba(236,72,153,0.35)' },
  themeTag: { backgroundColor: 'rgba(34,211,238,0.12)', borderColor: 'rgba(34,211,238,0.3)' },
  tagText: { color: '#e9e4ff', fontSize: fontSize.sm, fontWeight: '600', textTransform: 'capitalize' },

  actions: { flexDirection: 'row', gap: 10, marginTop: 26 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 },
  actionBtnLiked: { backgroundColor: 'rgba(236,72,153,0.12)', borderColor: 'rgba(236,72,153,0.35)' },
  actionText: { color: '#fff', fontSize: fontSize.sm, fontWeight: '700' },

  matchCard: { width: 130, height: 160, borderRadius: borderRadius.lg, overflow: 'hidden', marginRight: spacing.sm, justifyContent: 'flex-end', padding: spacing.sm },
  matchImage: { ...StyleSheet.absoluteFillObject },
  matchUsername: { color: '#fff', fontSize: fontSize.sm, fontWeight: '700' },
  matchSymbols: { color: 'rgba(255,255,255,0.7)', fontSize: fontSize.xs, marginTop: 2 },

  // Post / Discard bar
  actionBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.lg, paddingVertical: 14, paddingBottom: 28,
    backgroundColor: 'rgba(8,7,16,0.98)', borderTopWidth: 1, borderTopColor: 'rgba(139,92,246,0.22)',
  },
  discardBtn: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 20, paddingVertical: 13, borderRadius: 999, borderWidth: 1.5, borderColor: 'rgba(239,68,68,0.5)' },
  discardTxt: { color: '#ef4444', fontSize: fontSize.md, fontWeight: '700' },
  postBtnWrap: { flex: 1, marginLeft: 12, borderRadius: 999, overflow: 'hidden', shadowColor: '#a855f7', shadowOpacity: 0.5, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8 },
  postBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 15, borderRadius: 999 },
  postTxt: { color: '#fff', fontSize: fontSize.md, fontWeight: '800' },
  postedRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  postedTxt: { color: '#22c55e', fontSize: fontSize.md, fontWeight: '700' },
  viewFeedBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  viewFeedTxt: { color: '#a855f7', fontSize: fontSize.md, fontWeight: '700' },
});
