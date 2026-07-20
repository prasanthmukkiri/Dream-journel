import React, { memo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Dimensions,
} from 'react-native';
import { Image as FastImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing, borderRadius, fontSize, shadow } from '../utils/theme';

const { width } = Dimensions.get('window');
const CARD_WIDTH = width - spacing.md * 2;
const IMAGE_HEIGHT = CARD_WIDTH * 0.62;

const timeAgo = (dateStr) => {
  const seconds = Math.floor((Date.now() - new Date(dateStr)) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
};

const DreamCard = memo(({ dream, onPress, onLike, onComment }) => {
  const {
    image_url,
    thumb_url,
    title,
    transcript,
    symbols = [],
    like_count = 0,
    username,
    avatar_url,
    created_at,
    liked_by_me,
    emotion,
  } = dream;

  return (
    <TouchableOpacity
      style={styles.container}
      onPress={() => onPress(dream)}
      activeOpacity={0.92}
    >
      {/* Glow border effect */}
      <LinearGradient
        colors={['rgba(139,92,246,0.6)', 'rgba(236,72,153,0.3)', 'rgba(34,211,238,0.2)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.glowBorder}
      >
        <View style={styles.inner}>
          {/* Dream Image */}
          <View style={styles.imageWrapper}>
            <FastImage
              source={{ uri: thumb_url || image_url, priority: 'normal' }}
              style={styles.image}
              contentFit="cover"
            />
            <LinearGradient
              colors={['rgba(6,0,15,0)', 'rgba(6,0,15,0.5)', 'rgba(6,0,15,0.98)']}
              style={styles.gradient}
            />
            <LinearGradient
              colors={['rgba(6,0,15,0.4)', 'transparent']}
              style={styles.topGradient}
            />

            {/* Top row */}
            <View style={styles.topRow}>
              <View style={styles.userPill}>
                <FastImage
                  source={{ uri: avatar_url || `https://api.dicebear.com/7.x/thumbs/png?seed=${username}` }}
                  style={styles.avatar}
                />
                <Text style={styles.username}>{username}</Text>
              </View>
              <View style={styles.timePill}>
                <Ionicons name="time-outline" size={10} color={colors.accent} />
                <Text style={styles.time}>{timeAgo(created_at)}</Text>
              </View>
            </View>

            {/* Emotion badge */}
            {emotion && (
              <LinearGradient
                colors={['rgba(168,85,247,0.92)', 'rgba(236,72,153,0.88)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.emotionBadge}
              >
                <Ionicons name="sparkles" size={10} color="#fff" />
                <Text style={styles.emotionText}>{emotion}</Text>
              </LinearGradient>
            )}
          </View>

          {/* Content */}
          <View style={styles.content}>
            <Text style={styles.title} numberOfLines={1}>{title || 'Untitled Dream'}</Text>
            <Text style={styles.transcript} numberOfLines={2}>{transcript}</Text>

            {symbols.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.symbolsRow}>
                {symbols.slice(0, 6).map((sym, i) => (
                  <View key={i} style={styles.pill}>
                    <Text style={styles.pillText}>✦ {sym}</Text>
                  </View>
                ))}
              </ScrollView>
            )}

            <View style={styles.actions}>
              <TouchableOpacity
                style={[styles.actionBtn, liked_by_me && styles.actionBtnLiked]}
                onPress={() => onLike(dream.id)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={liked_by_me ? 'heart' : 'heart-outline'}
                  size={17}
                  color={liked_by_me ? colors.pink : colors.subtitle}
                />
                {like_count > 0 && <Text style={[styles.actionText, liked_by_me && { color: colors.pink }]}>{like_count}</Text>}
              </TouchableOpacity>

              <TouchableOpacity style={styles.actionBtn} onPress={() => onComment(dream)} activeOpacity={0.7}>
                <Ionicons name="chatbubble-outline" size={16} color={colors.subtitle} />
              </TouchableOpacity>

              <TouchableOpacity style={styles.actionBtn} activeOpacity={0.7}>
                <Ionicons name="share-social-outline" size={16} color={colors.subtitle} />
              </TouchableOpacity>

              <View style={{ flex: 1 }} />
              <View style={styles.dreamBadge}>
                <Ionicons name="moon" size={11} color={colors.glow} />
                <Text style={styles.dreamBadgeText}>Dream</Text>
              </View>
            </View>
          </View>
        </View>
      </LinearGradient>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  container: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.md + 4,
    borderRadius: borderRadius.xl,
    ...shadow.card,
  },
  glowBorder: {
    borderRadius: borderRadius.xl,
    padding: 1,
  },
  inner: {
    borderRadius: borderRadius.xl - 1,
    overflow: 'hidden',
    backgroundColor: colors.cardSolid,
  },
  imageWrapper: {
    width: '100%',
    height: IMAGE_HEIGHT,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  gradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: IMAGE_HEIGHT,
  },
  topGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 60,
  },
  topRow: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    right: spacing.sm,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  userPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    gap: 6,
  },
  avatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.glow,
  },
  username: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
    gap: 4,
    borderWidth: 1,
    borderColor: 'rgba(139,92,246,0.3)',
  },
  time: {
    color: colors.accent,
    fontSize: 10,
    fontWeight: '600',
  },
  emotionBadge: {
    position: 'absolute',
    bottom: spacing.sm,
    right: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: borderRadius.full,
    shadowColor: '#ec4899',
    shadowOpacity: 0.5,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  emotionText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.2,
    textTransform: 'capitalize',
  },
  content: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
    letterSpacing: 0.2,
    marginBottom: 5,
  },
  transcript: {
    color: colors.subtitle,
    fontSize: fontSize.sm,
    lineHeight: 20,
    marginBottom: spacing.sm,
    opacity: 0.85,
  },
  symbolsRow: {
    marginBottom: spacing.sm,
  },
  pill: {
    backgroundColor: 'rgba(139,92,246,0.15)',
    borderColor: 'rgba(139,92,246,0.4)',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
    marginRight: 6,
  },
  pillText: {
    color: colors.glowStrong,
    fontSize: 11,
    fontWeight: '500',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.sm + 2,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
    marginTop: 4,
    paddingBottom: 4,
    gap: 8,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: borderRadius.full,
    gap: 6,
  },
  actionBtnLiked: {
    backgroundColor: 'rgba(236,72,153,0.12)',
    borderColor: 'rgba(236,72,153,0.35)',
  },
  actionText: {
    color: colors.subtitle,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  dreamBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(139,92,246,0.1)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: 'rgba(139,92,246,0.25)',
  },
  dreamBadgeText: {
    color: colors.glow,
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
});

export default DreamCard;
