import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  RefreshControl, TextInput,
} from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { Image as FastImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { getConversations, getMessageRequests, muteConversation, deleteConversation, markThreadRead } from '../services/api';
import { onSocket, connectSocket } from '../services/socket';
import Stars from '../components/Stars';
import LoginGate from '../components/LoginGate';
import ErrorRetry from '../components/ErrorRetry';
import { ConvSkeleton } from '../components/Skeleton';
import { colors, fontSize, spacing, borderRadius, tabBarReserve } from '../utils/theme';
import haptics from '../utils/haptics';
import { getToken as getTokenSecure } from '../utils/tokenStore';
import useCachedData from '../hooks/useCachedData';

const AVATAR_GRADS = [
  ['#1e40af','#7c3aed'], ['#6d28d9','#ec4899'],
  ['#0e7490','#1d4ed8'], ['#7c3aed','#db2777'],
];

const timeLabel = (d) => {
  if (!d) return '';
  const date = new Date(d);
  const s = Math.floor((Date.now() - date.getTime()) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  const days = Math.floor(s / 86400);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const ConvRow = ({ item, index, onPress, onMute, onDelete, onMarkRead }) => {
  const swipeRef = useRef(null);
  const grad = AVATAR_GRADS[index % AVATAR_GRADS.length];
  const unread = item.unread > 0;
  const close = () => swipeRef.current?.close?.();

  const preview = item.content
    ? (item.last_mine ? `You: ${item.content}` : item.content)
    : 'Tap to open the conversation';

  const rightActions = () => (
    <View style={row.actions}>
      {unread && (
        <TouchableOpacity style={[row.action, { backgroundColor: '#0e7490' }]} onPress={() => { close(); onMarkRead(item); }}>
          <Ionicons name="checkmark-done" size={18} color="#fff" />
          <Text style={row.actionTxt}>Read</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity style={[row.action, { backgroundColor: '#6d28d9' }]} onPress={() => { close(); onMute(item); }}>
        <Ionicons name={item.muted ? 'notifications' : 'notifications-off'} size={18} color="#fff" />
        <Text style={row.actionTxt}>{item.muted ? 'Unmute' : 'Mute'}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={[row.action, { backgroundColor: '#b91c1c' }]} onPress={() => { close(); onDelete(item); }}>
        <Ionicons name="trash" size={18} color="#fff" />
        <Text style={row.actionTxt}>Delete</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <Swipeable ref={swipeRef} renderRightActions={rightActions} overshootRight={false} friction={2}>
      <TouchableOpacity style={[row.container, unread && row.containerUnread]} onPress={onPress} activeOpacity={0.85}>
        <View>
          {item.avatar ? (
            <FastImage source={{ uri: item.avatar }} style={row.avatarImg} />
          ) : (
            <LinearGradient colors={grad} style={row.avatar} start={{x:0,y:0}} end={{x:1,y:1}}>
              <Text style={row.avatarText}>{(item.username||'?')[0].toUpperCase()}</Text>
            </LinearGradient>
          )}
          {item.online && <View style={row.onlineDot} />}
        </View>

        <View style={row.body}>
          <View style={row.topLine}>
            <Text style={[row.name, unread && row.nameUnread]} numberOfLines={1}>{item.username}</Text>
            <Text style={[row.time, unread && row.timeUnread]}>{timeLabel(item.lastAt)}</Text>
          </View>
          <View style={row.bottomLine}>
            {item.muted && <Ionicons name="notifications-off" size={12} color={colors.muted} style={{ marginRight: 4 }} />}
            <Text style={[row.preview, unread && row.previewUnread]} numberOfLines={1}>{preview}</Text>
            {unread ? (
              <View style={row.badge}><Text style={row.badgeTxt}>{item.unread > 99 ? '99+' : item.unread}</Text></View>
            ) : null}
          </View>
        </View>
      </TouchableOpacity>
    </Swipeable>
  );
};

const row = StyleSheet.create({
  container: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, paddingHorizontal: spacing.md, gap: spacing.md,
    backgroundColor: colors.background,
  },
  containerUnread: { backgroundColor: 'rgba(139,92,246,0.06)' },
  avatar: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  avatarImg: { width: 54, height: 54, borderRadius: 27, borderWidth: 1.5, borderColor: 'rgba(139,92,246,0.3)' },
  avatarText: { color: '#fff', fontSize: 22, fontWeight: '800' },
  onlineDot: { position: 'absolute', bottom: 1, right: 1, width: 14, height: 14, borderRadius: 7, backgroundColor: '#34d399', borderWidth: 2.5, borderColor: colors.background },
  body: { flex: 1 },
  topLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 8 },
  name: { color: colors.textDim, fontSize: fontSize.md, fontWeight: '600', flex: 1 },
  nameUnread: { color: colors.text, fontWeight: '800' },
  time: { color: colors.subtitle, fontSize: 12 },
  timeUnread: { color: colors.accent, fontWeight: '700' },
  bottomLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  preview: { color: colors.subtitle, fontSize: fontSize.sm, flex: 1 },
  previewUnread: { color: colors.textDim, fontWeight: '600' },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: '#8b5cf6', alignItems: 'center', justifyContent: 'center' },
  badgeTxt: { color: '#fff', fontSize: 11, fontWeight: '800' },
  actions: { flexDirection: 'row' },
  action: { width: 72, alignItems: 'center', justifyContent: 'center', gap: 3 },
  actionTxt: { color: '#fff', fontSize: 11, fontWeight: '700' },
});

export default function MessagesScreen({ navigation }) {
  const [authed, setAuthed] = useState(null);
  const [query, setQuery] = useState('');
  const [requestCount, setRequestCount] = useState(0);

  const { data, loading, refreshing, error, refresh, setData } = useCachedData(
    'conversations',
    async () => {
      const { data: d } = await getConversations();
      return (d.conversations || []).map((c) => ({
        other_id: c.other_id, username: c.other_username, avatar: c.other_avatar,
        content: c.content, lastAt: c.created_at, last_mine: c.last_mine,
        unread: c.unread || 0, muted: c.muted, online: c.online,
      }));
    },
    { autoFetch: false }
  );
  const conversations = data || [];

  const loadRequests = useCallback(async () => {
    try { const { data: d } = await getMessageRequests(); setRequestCount((d.requests || []).length); } catch (_) {}
  }, []);

  useEffect(() => {
    const check = async () => setAuthed(!!(await getTokenSecure()));
    check();
    return navigation.addListener('focus', check);
  }, [navigation]);

  useEffect(() => { if (authed) { refresh(); loadRequests(); } }, [authed, refresh, loadRequests]);
  useEffect(() => navigation.addListener('focus', () => { if (authed) { refresh(); loadRequests(); } }), [navigation, authed, refresh, loadRequests]);

  // Live: new DMs refresh the list; presence updates flip the online dots.
  useEffect(() => {
    if (!authed) return;
    const offs = [];
    (async () => {
      await connectSocket();
      offs.push(onSocket('dm:new', () => { refresh(); loadRequests(); }));
      offs.push(onSocket('notif:new', () => loadRequests()));
      offs.push(onSocket('presence', ({ userId, online }) => {
        setData((prev) => prev && prev.map((c) => (c.other_id === userId ? { ...c, online } : c)));
      }));
    })();
    return () => offs.forEach((f) => f && f());
  }, [authed, refresh, loadRequests, setData]);

  const onMute = async (item) => {
    haptics.light();
    setData((prev) => prev && prev.map((c) => (c.other_id === item.other_id ? { ...c, muted: !c.muted } : c)));
    try { await muteConversation(item.other_id, !item.muted); } catch (_) {}
  };
  const onMarkRead = async (item) => {
    setData((prev) => prev && prev.map((c) => (c.other_id === item.other_id ? { ...c, unread: 0 } : c)));
    try { await markThreadRead(item.other_id); } catch (_) {}
  };
  const onDelete = (item) => {
    haptics.warning?.();
    setData((prev) => prev && prev.filter((c) => c.other_id !== item.other_id));
    deleteConversation(item.other_id).catch(() => {});
  };

  const filtered = query.trim()
    ? conversations.filter((c) => (c.username || '').toLowerCase().includes(query.trim().toLowerCase()))
    : conversations;

  if (authed === null) return null;
  if (!authed) return (
    <LoginGate
      icon="chatbubbles-outline" title="Messages"
      description="Login to message other dreamers and see your conversations here."
      onLogin={() => navigation.navigate('Login')}
    />
  );

  return (
    <View style={s.container}>
      <Stars />

      {/* Search */}
      <View style={s.searchBox}>
        <Ionicons name="search" size={17} color={colors.muted} />
        <TextInput
          style={s.searchInput}
          placeholder="Search conversations"
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
        />
        {query.length > 0 && (
          <TouchableOpacity onPress={() => setQuery('')}><Ionicons name="close-circle" size={17} color={colors.muted} /></TouchableOpacity>
        )}
      </View>

      {/* The list always renders, so the Dream-matches row is visible even while
          conversations load — the screen is never a blank void. The empty slot
          walks three honest states: skeletons → error+retry → truly empty. */}
      <FlatList
            data={filtered}
            keyExtractor={(c) => c.other_id}
            renderItem={({ item, index }) => (
              <ConvRow
                item={item} index={index}
                onPress={() => {
                  haptics.light();
                  onMarkRead(item);
                  navigation.navigate('Chat', { match: { matched_user_id: item.other_id, matched_username: item.username, matched_symbols: [] } });
                }}
                onMute={onMute} onDelete={onDelete} onMarkRead={onMarkRead}
              />
            )}
            contentContainerStyle={{ paddingBottom: tabBarReserve, flexGrow: 1 }}
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { refresh(true); loadRequests(); }} tintColor="#a855f7" />}
            ListHeaderComponent={
              <>
                <TouchableOpacity style={s.matchRow} onPress={() => { haptics.light(); navigation.navigate('Matches'); }} activeOpacity={0.85}>
                  <View style={s.matchIcon}><Ionicons name="sparkles" size={20} color="#22d3ee" /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.requestTitle}>Dream matches</Text>
                    <Text style={s.requestSub}>People who dreamt like you</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </TouchableOpacity>
                <TouchableOpacity style={s.connRow} onPress={() => { haptics.light(); navigation.navigate('Connections'); }} activeOpacity={0.85}>
                  <View style={s.connIcon}><Ionicons name="people" size={20} color="#22c55e" /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.requestTitle}>Connections</Text>
                    <Text style={s.requestSub}>Your accepted dream connections & requests</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </TouchableOpacity>
                {requestCount > 0 && (
                  <TouchableOpacity style={s.requestRow} onPress={() => { haptics.light(); navigation.navigate('MessageRequests'); }} activeOpacity={0.85}>
                    <View style={s.requestIcon}><Ionicons name="chatbubble-ellipses" size={20} color="#a855f7" /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.requestTitle}>Message requests</Text>
                      <Text style={s.requestSub}>{requestCount} pending · tap to review</Text>
                    </View>
                    <View style={s.requestBadge}><Text style={s.requestBadgeTxt}>{requestCount}</Text></View>
                    <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                  </TouchableOpacity>
                )}
              </>
            }
            ListEmptyComponent={
              loading ? <ConvSkeleton count={6} />
              : error ? <ErrorRetry message="Couldn't load your conversations." onRetry={() => { refresh(); loadRequests(); }} />
              : (
                <View style={s.empty}>
                  <View style={s.emptyCircle}><Ionicons name="chatbubbles-outline" size={36} color="rgba(34,211,238,0.4)" /></View>
                  <Text style={s.emptyTitle}>{query ? 'No matches' : 'No messages yet'}</Text>
                  {!query && <Text style={s.emptySub}>Find a dreamer and start a conversation.</Text>}
                  {!query && (
                    <TouchableOpacity style={s.findBtn} onPress={() => { haptics.medium(); navigation.navigate('Search'); }}>
                      <LinearGradient colors={['#5b21b6','#ec4899']} start={{x:0,y:0}} end={{x:1,y:0}} style={s.findBtnInner}>
                        <Ionicons name="search" size={16} color="#fff" />
                        <Text style={s.findBtnText}>Find people</Text>
                      </LinearGradient>
                    </TouchableOpacity>
                  )}
                </View>
              )
            }
          />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: spacing.md, marginTop: spacing.sm, marginBottom: 6, paddingHorizontal: 12, height: 42, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  searchInput: { flex: 1, color: colors.text, fontSize: 15 },
  requestRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.md, paddingVertical: 12, marginBottom: 4, backgroundColor: 'rgba(168,85,247,0.08)', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  requestIcon: { width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(168,85,247,0.16)', alignItems: 'center', justifyContent: 'center' },
  matchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.md, paddingVertical: 12, marginBottom: 4, backgroundColor: 'rgba(34,211,238,0.07)', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  matchIcon: { width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(34,211,238,0.14)', alignItems: 'center', justifyContent: 'center' },
  connRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.md, paddingVertical: 12, marginBottom: 4, backgroundColor: 'rgba(34,197,94,0.07)', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  connIcon: { width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(34,197,94,0.14)', alignItems: 'center', justifyContent: 'center' },
  requestTitle: { color: colors.text, fontSize: fontSize.md, fontWeight: '800' },
  requestSub: { color: colors.subtitle, fontSize: 13, marginTop: 2 },
  requestBadge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: '#a855f7', alignItems: 'center', justifyContent: 'center' },
  requestBadgeTxt: { color: '#fff', fontSize: 12, fontWeight: '800' },
  empty: { alignItems: 'center', paddingTop: 80, paddingHorizontal: spacing.xl },
  emptyCircle: { width: 80, height: 80, borderRadius: 40, borderWidth: 1, borderColor: 'rgba(34,211,238,0.25)', alignItems: 'center', justifyContent: 'center', marginBottom: spacing.lg, backgroundColor: 'rgba(34,211,238,0.05)' },
  emptyTitle: { color: colors.text, fontSize: fontSize.xl, fontWeight: '800', marginBottom: spacing.sm },
  emptySub: { color: colors.subtitle, fontSize: fontSize.md, textAlign: 'center', lineHeight: 24, marginBottom: spacing.xl },
  findBtn: { borderRadius: borderRadius.full, overflow: 'hidden' },
  findBtnInner: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: spacing.xl, paddingVertical: 14 },
  findBtnText: { color: '#fff', fontSize: fontSize.md, fontWeight: '700' },
});
