import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  RefreshControl, ActivityIndicator, Platform, StatusBar,
} from 'react-native';
import { Image as FastImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { getConnections, respondConnection } from '../services/api';
import Stars from '../components/Stars';
import { colors, fontSize } from '../utils/theme';
import haptics from '../utils/haptics';
import useCachedData from '../hooks/useCachedData';

const SERIF = Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' });
const STATUS_TOP = Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 52;

const Row = ({ item, onRespond, onChat }) => {
  const pct = Math.round((item.score || 0) * 100);
  const accepted = item.status === 'accepted';
  const waiting = item.status === 'pending' && item.my_accepted && !item.their_accepted;
  const canRespond = item.status === 'pending' && !item.my_accepted;

  return (
    <View style={s.card}>
      <View style={s.top}>
        <LinearGradient colors={['#a855f7', '#ec4899']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.ring}>
          <View style={s.ringInner}>
            <FastImage source={{ uri: item.other_avatar || `https://api.dicebear.com/7.x/thumbs/png?seed=${item.other_username}` }} style={s.avatar} />
          </View>
        </LinearGradient>
        <View style={{ flex: 1 }}>
          <Text style={s.name}>@{item.other_username}</Text>
          <View style={s.matchPill}>
            <Ionicons name="sparkles" size={11} color="#c4b5fd" />
            <Text style={s.matchTxt}>{pct}% dream match</Text>
          </View>
        </View>
      </View>

      {accepted ? (
        <TouchableOpacity style={s.chatBtn} activeOpacity={0.85} onPress={() => onChat(item)}>
          <LinearGradient colors={['#a855f7', '#7c3aed']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.chatGrad}>
            <Ionicons name="chatbubble" size={16} color="#fff" />
            <Text style={s.chatTxt}>Open chat</Text>
          </LinearGradient>
        </TouchableOpacity>
      ) : waiting ? (
        <View style={s.waiting}>
          <Ionicons name="hourglass-outline" size={14} color="#8b8499" />
          <Text style={s.waitingTxt}>Waiting for @{item.other_username} to accept</Text>
        </View>
      ) : canRespond ? (
        <View style={s.actions}>
          <TouchableOpacity style={s.declineBtn} activeOpacity={0.8} onPress={() => onRespond(item.id, false)}>
            <Text style={s.declineTxt}>Decline</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.acceptBtn} activeOpacity={0.85} onPress={() => onRespond(item.id, true)}>
            <LinearGradient colors={['#a855f7', '#ec4899']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.acceptGrad}>
              <Text style={s.acceptTxt}>Accept</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
};

export default function ConnectionsScreen({ navigation }) {
  // Last-seen list renders instantly (even after an app restart); the focus
  // effect refreshes it in the background.
  const { data, loading, refreshing, refresh, setData } = useCachedData(
    'connections',
    async () => {
      const { data: d } = await getConnections();
      return d.connections || [];
    },
    { autoFetch: false }
  );
  const items = data || [];

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  const onRespond = async (id, accept) => {
    accept ? haptics.success() : haptics.light();
    setData(prev => (prev || []).map(c => c.id === id
      ? (accept ? { ...c, my_accepted: true, status: c.their_accepted ? 'accepted' : 'pending' } : null)
      : c).filter(Boolean));
    try { await respondConnection(id, accept); } catch (_) {}
    refresh();
  };

  const onChat = (item) => {
    haptics.light();
    navigation.navigate('Chat', { match: { matched_user_id: item.other_id, matched_username: item.other_username, matched_symbols: [] } });
  };

  return (
    <View style={s.container}>
      <Stars />
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.back} activeOpacity={0.8}>
          <Ionicons name="chevron-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Dream Connections</Text>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <ActivityIndicator color="#a78bfa" size="large" style={{ marginTop: 60 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={i => i.id}
          renderItem={({ item }) => <Row item={item} onRespond={onRespond} onChat={onChat} />}
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => refresh(true)} tintColor="#a78bfa" />}
          ListEmptyComponent={
            <View style={s.empty}>
              <Ionicons name="git-merge-outline" size={46} color="rgba(167,139,250,0.35)" />
              <Text style={s.emptyTitle}>No connections yet</Text>
              <Text style={s.emptySub}>When you and another dreamer match 90% or more, you'll both be invited to connect here.</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#08070e' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingTop: STATUS_TOP + 8, paddingBottom: 10 },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontFamily: SERIF, color: '#fbfaff', fontSize: 20, fontWeight: Platform.OS === 'ios' ? '600' : 'normal' },

  card: { backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 18, borderWidth: 1, borderColor: 'rgba(139,92,246,0.18)', padding: 16, marginBottom: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  ring: { width: 56, height: 56, borderRadius: 28, padding: 2.5 },
  ringInner: { width: '100%', height: '100%', borderRadius: 26, overflow: 'hidden', borderWidth: 2, borderColor: '#08070e' },
  avatar: { width: '100%', height: '100%' },
  name: { color: '#fbfaff', fontSize: 16, fontWeight: '800' },
  matchPill: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6, alignSelf: 'flex-start', backgroundColor: 'rgba(139,92,246,0.14)', borderWidth: 1, borderColor: 'rgba(139,92,246,0.3)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  matchTxt: { color: '#c4b5fd', fontSize: 12, fontWeight: '700' },

  actions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  declineBtn: { flex: 1, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center', paddingVertical: 12 },
  declineTxt: { color: '#cfc9df', fontSize: 14, fontWeight: '700' },
  acceptBtn: { flex: 1, borderRadius: 12, overflow: 'hidden' },
  acceptGrad: { alignItems: 'center', justifyContent: 'center', paddingVertical: 13 },
  acceptTxt: { color: '#fff', fontSize: 14, fontWeight: '800' },

  chatBtn: { marginTop: 16, borderRadius: 12, overflow: 'hidden' },
  chatGrad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 13 },
  chatTxt: { color: '#fff', fontSize: 14, fontWeight: '800' },

  waiting: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 12, paddingVertical: 11, paddingHorizontal: 14 },
  waitingTxt: { color: '#8b8499', fontSize: 13 },

  empty: { alignItems: 'center', paddingTop: 80, paddingHorizontal: 36 },
  emptyTitle: { color: '#fbfaff', fontSize: 18, fontWeight: '800', marginTop: 16 },
  emptySub: { color: '#8b8499', fontSize: 14, textAlign: 'center', lineHeight: 21, marginTop: 8 },
});
