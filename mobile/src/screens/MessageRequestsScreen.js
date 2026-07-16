import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, StatusBar, Platform,
} from 'react-native';
import { Image as FastImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { getMessageRequests, acceptMessageRequest, declineMessageRequest } from '../services/api';
import { colors, fontSize, spacing } from '../utils/theme';
import haptics from '../utils/haptics';

const avatarFor = (u) => u.from_avatar || `https://api.dicebear.com/7.x/thumbs/png?seed=${u.from_username}`;

// Pending incoming DM requests — accept to open the chat, decline to drop it.
export default function MessageRequestsScreen({ navigation }) {
  const [requests, setRequests] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try { const { data } = await getMessageRequests(); setRequests(data.requests || []); }
    catch (_) { setRequests([]); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const accept = async (r) => {
    haptics.success();
    setRequests((p) => p.filter((x) => x.from_id !== r.from_id));
    try {
      await acceptMessageRequest(r.from_id);
      navigation.replace('Chat', { match: { matched_user_id: r.from_id, matched_username: r.from_username, matched_symbols: [] } });
    } catch (_) {}
  };
  const decline = async (r) => {
    haptics.light();
    setRequests((p) => p.filter((x) => x.from_id !== r.from_id));
    try { await declineMessageRequest(r.from_id); } catch (_) {}
  };

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <LinearGradient colors={['#15032b', 'transparent']} style={s.header}>
        <View style={s.headerRow}>
          <TouchableOpacity onPress={() => { haptics.light(); navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs'); }} style={s.back}>
            <Ionicons name="chevron-back" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={s.title}>Message requests</Text>
          <View style={{ width: 38 }} />
        </View>
      </LinearGradient>

      {loading ? (
        <View style={s.center}><ActivityIndicator color={colors.glow} size="large" /></View>
      ) : (
        <FlatList
          data={requests || []}
          keyExtractor={(r) => r.from_id}
          contentContainerStyle={{ paddingTop: 8, paddingBottom: 40, flexGrow: 1 }}
          renderItem={({ item }) => (
            <View style={s.row}>
              <TouchableOpacity onPress={() => navigation.navigate('UserProfile', { username: item.from_username })}>
                <FastImage source={{ uri: avatarFor(item) }} style={s.avatar} />
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <Text style={s.name}>@{item.from_username}</Text>
                {item.preview ? <Text style={s.preview} numberOfLines={1}>{item.preview}</Text> : null}
                <View style={s.btns}>
                  <TouchableOpacity style={s.acceptBtn} onPress={() => accept(item)} activeOpacity={0.85}>
                    <Text style={s.acceptTxt}>Accept</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={s.declineBtn} onPress={() => decline(item)} activeOpacity={0.85}>
                    <Text style={s.declineTxt}>Decline</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          )}
          ListEmptyComponent={
            <View style={s.center}>
              <Ionicons name="checkmark-done-circle-outline" size={44} color={colors.muted} />
              <Text style={s.empty}>No pending requests</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { paddingTop: Platform.OS === 'ios' ? 56 : 42, paddingBottom: 10, paddingHorizontal: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontSize: 18, fontWeight: '900' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingTop: 80 },
  empty: { color: colors.subtitle, fontSize: 15, fontWeight: '600' },
  row: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 12, alignItems: 'flex-start' },
  avatar: { width: 50, height: 50, borderRadius: 25, borderWidth: 1.5, borderColor: 'rgba(139,92,246,0.3)' },
  name: { color: colors.text, fontSize: fontSize.md, fontWeight: '800' },
  preview: { color: colors.subtitle, fontSize: 13, marginTop: 2 },
  btns: { flexDirection: 'row', gap: 10, marginTop: 10 },
  acceptBtn: { paddingHorizontal: 22, paddingVertical: 8, borderRadius: 50, backgroundColor: '#7c3aed' },
  acceptTxt: { color: '#fff', fontSize: 13, fontWeight: '800' },
  declineBtn: { paddingHorizontal: 22, paddingVertical: 8, borderRadius: 50, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
  declineTxt: { color: colors.subtitle, fontSize: 13, fontWeight: '700' },
});
