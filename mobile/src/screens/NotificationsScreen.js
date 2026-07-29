import React, { useEffect } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  RefreshControl, ActivityIndicator,
} from 'react-native';
import { Image as FastImage } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { getNotifications, markAllRead, acceptMessageRequest, declineMessageRequest } from '../services/api';
import { colors, fontSize, spacing, borderRadius } from '../utils/theme';
import Stars from '../components/Stars';
import { NotifSkeleton } from '../components/Skeleton';
import haptics from '../utils/haptics';
import useCachedData from '../hooks/useCachedData';

const ICONS = {
  like:    { name: 'heart',           color: '#ec4899', bg: 'rgba(236,72,153,0.15)' },
  comment: { name: 'chatbubble',      color: '#8b5cf6', bg: 'rgba(139,92,246,0.15)' },
  follow:  { name: 'person-add',      color: '#22c55e', bg: 'rgba(34,197,94,0.15)'  },
  share:   { name: 'arrow-redo',      color: '#22d3ee', bg: 'rgba(34,211,238,0.15)' },
  match:   { name: 'git-merge',       color: '#f59e0b', bg: 'rgba(245,158,11,0.15)' },
  match_request:  { name: 'git-merge', color: '#a855f7', bg: 'rgba(168,85,247,0.18)' },
  match_accepted: { name: 'sparkles',  color: '#22d3ee', bg: 'rgba(34,211,238,0.16)' },
  message_request: { name: 'chatbubble-ellipses', color: '#a855f7', bg: 'rgba(168,85,247,0.18)' },
  default: { name: 'notifications',   color: '#a78bfa', bg: 'rgba(167,139,250,0.15)' },
};

const timeAgo = (dateStr) => {
  const diff = Date.now() - new Date(dateStr).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
};

const NotifRow = ({ item, onPress, onAccept, onDecline }) => {
  const cfg = ICONS[item.type] || ICONS.default;
  const isRequest = item.type === 'message_request';
  const Wrapper = onPress && !isRequest ? TouchableOpacity : View;
  return (
    <Wrapper style={[s.row, !item.read && s.rowUnread]} onPress={onPress} activeOpacity={0.7}>
      {/* Actor avatar + type icon */}
      <View style={s.avatarWrap}>
        <FastImage
          source={{ uri: item.actor_avatar || `https://api.dicebear.com/7.x/thumbs/png?seed=${item.actor_username}` }}
          style={s.avatar}
        />
        <View style={[s.typeBadge, { backgroundColor: cfg.bg }]}>
          <Ionicons name={cfg.name} size={11} color={cfg.color} />
        </View>
      </View>

      {/* Message + inline actions */}
      <View style={s.body}>
        <Text style={s.message} numberOfLines={2}>{item.message}</Text>
        <Text style={s.time}>{timeAgo(item.created_at)}</Text>
        {isRequest && (
          <View style={s.reqBtns}>
            <TouchableOpacity style={s.acceptBtn} onPress={onAccept} activeOpacity={0.85}>
              <Text style={s.acceptTxt}>Accept</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.declineBtn} onPress={onDecline} activeOpacity={0.85}>
              <Text style={s.declineTxt}>Decline</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Dream thumbnail if available */}
      {!isRequest && item.dream_image ? (
        <FastImage source={{ uri: item.dream_image }} style={s.thumb} contentFit="cover" />
      ) : null}

      {/* Unread dot */}
      {!item.read && !isRequest && <View style={s.dot} />}
    </Wrapper>
  );
};

export default function NotificationsScreen({ navigation }) {
  // Cached: the last notifications render instantly while a fresh copy loads.
  const { data: notifs, loading, refreshing, refresh, setData } = useCachedData(
    'notifications',
    async () => {
      const { data } = await getNotifications();
      markAllRead().catch(() => {}); // opening the screen marks them read
      return data.notifications || [];
    }
  );
  // Refresh when the screen regains focus so new notifications appear.
  useEffect(() => navigation.addListener('focus', () => refresh()), [navigation, refresh]);

  const list = notifs || [];
  const unreadCount = list.filter(n => !n.read).length;

  const openNotif = (item) => {
    if (item.type === 'match') {
      navigation.navigate('Matches');
    } else if (item.type === 'match_request' || item.type === 'match_accepted') {
      navigation.navigate('Connections');
    } else if (item.dream_id) {
      navigation.navigate('PostDetail', { postId: item.dream_id });
    }
  };
  const destOf = (item) =>
    (item.type === 'match' || item.type === 'match_request' || item.type === 'match_accepted') || item.dream_id;

  const onAcceptRequest = async (item) => {
    haptics.success();
    setData(p => (p || []).filter(n => n.id !== item.id));
    try {
      await acceptMessageRequest(item.actor_id);
      navigation.navigate('Chat', { match: { matched_user_id: item.actor_id, matched_username: item.actor_username, matched_symbols: [] } });
    } catch (_) {}
  };
  const onDeclineRequest = async (item) => {
    haptics.light();
    setData(p => (p || []).filter(n => n.id !== item.id));
    try { await declineMessageRequest(item.actor_id); } catch (_) {}
  };

  return (
    <View style={s.container}>
      <Stars />

      {/* Header */}
      <LinearGradient colors={['rgba(14,0,32,0.98)', 'transparent']} style={s.headerGrad}>
        <View style={s.header}>
          <TouchableOpacity onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs')} style={s.back}>
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={s.title}>Notifications</Text>
          {unreadCount > 0 && (
            <View style={s.badge}>
              <Text style={s.badgeTxt}>{unreadCount}</Text>
            </View>
          )}
        </View>
      </LinearGradient>

      {loading ? (
        <NotifSkeleton />
      ) : (
        <FlatList
          data={list}
          keyExtractor={i => i.id}
          renderItem={({ item }) => (
            <NotifRow
              item={item}
              onPress={destOf(item) ? () => openNotif(item) : undefined}
              onAccept={() => onAcceptRequest(item)}
              onDecline={() => onDeclineRequest(item)}
            />
          )}
          contentContainerStyle={{ paddingTop: 90, paddingBottom: 40 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => refresh(true)}
              tintColor="#8b5cf6"
            />
          }
          ItemSeparatorComponent={() => <View style={s.sep} />}
          ListEmptyComponent={
            <View style={s.empty}>
              <View style={s.emptyIcon}>
                <Ionicons name="notifications-off-outline" size={44} color="#8b5cf6" />
              </View>
              <Text style={s.emptyTitle}>All quiet</Text>
              <Text style={s.emptySub}>Likes, comments and follows{'\n'}will appear here</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  headerGrad: { position: 'absolute', top: 0, left: 0, right: 0, height: 100, zIndex: 10 },
  header: { flexDirection: 'row', alignItems: 'center', paddingTop: 52, paddingHorizontal: 16, gap: 12 },
  back: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.07)' },
  title: { flex: 1, color: colors.text, fontSize: fontSize.xl, fontWeight: '900' },
  badge: { backgroundColor: '#ec4899', borderRadius: 12, minWidth: 24, height: 24, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  badgeTxt: { color: '#fff', fontSize: 12, fontWeight: '800' },

  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, gap: 12 },
  rowUnread: { backgroundColor: 'rgba(139,92,246,0.06)' },
  avatarWrap: { position: 'relative' },
  avatar: { width: 46, height: 46, borderRadius: 23, borderWidth: 1.5, borderColor: 'rgba(139,92,246,0.3)' },
  typeBadge: { position: 'absolute', bottom: -2, right: -2, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.background },
  body: { flex: 1 },
  message: { color: colors.text, fontSize: fontSize.sm, lineHeight: 20 },
  time: { color: colors.subtitle, fontSize: fontSize.xs, marginTop: 3 },
  thumb: { width: 46, height: 46, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(139,92,246,0.2)' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#8b5cf6' },
  reqBtns: { flexDirection: 'row', gap: 10, marginTop: 10 },
  acceptBtn: { paddingHorizontal: 18, paddingVertical: 7, borderRadius: 50, backgroundColor: '#7c3aed' },
  acceptTxt: { color: '#fff', fontSize: 13, fontWeight: '800' },
  declineBtn: { paddingHorizontal: 18, paddingVertical: 7, borderRadius: 50, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
  declineTxt: { color: colors.subtitle, fontSize: 13, fontWeight: '700' },
  sep: { height: 1, backgroundColor: 'rgba(255,255,255,0.04)', marginLeft: 74 },

  empty: { alignItems: 'center', paddingTop: 80 },
  emptyIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: 'rgba(139,92,246,0.12)', alignItems: 'center', justifyContent: 'center', marginBottom: 20, borderWidth: 1, borderColor: 'rgba(139,92,246,0.25)' },
  emptyTitle: { color: colors.text, fontSize: fontSize.xl, fontWeight: '900', marginBottom: 8 },
  emptySub: { color: colors.subtitle, fontSize: fontSize.sm, textAlign: 'center', lineHeight: 22 },
});
