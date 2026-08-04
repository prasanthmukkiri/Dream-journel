import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, StatusBar, Platform, Alert } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearToken } from '../../utils/tokenStore';
import { connectSocket, disconnectSocket, onSocket } from '../../services/socket';
import { adminMe, adminSupportAccept } from '../../services/api';
import { colors } from '../../utils/theme';
import AdminManagement from './AdminManagement';
import AdminDashboard from './AdminDashboard';
import AdminAnalytics from './AdminAnalytics';
import AdminChat from './AdminChat';
import AdminProfile from './AdminProfile';

const FULL_TABS = [
  { key: 'management', label: 'Manage',    icon: 'people' },
  { key: 'dashboard',  label: 'Dashboard', icon: 'speedometer' },
  { key: 'analytics',  label: 'Analytics', icon: 'stats-chart' },
  { key: 'chat',       label: 'Chat',      icon: 'chatbubbles' },
  { key: 'profile',    label: 'Profile',   icon: 'person-circle' },
];

// Customer-support agents get a focused console: their inbox + profile only.
const SUPPORT_TABS = [
  { key: 'chat',    label: 'Support', icon: 'chatbubbles' },
  { key: 'profile', label: 'Profile', icon: 'person-circle' },
];

export default function AdminHomeScreen({ navigation, route }) {
  const [admin, setAdmin] = useState(route.params?.admin || {});
  const isSupport = admin.role === 'support';
  const [tab, setTab] = useState(route.params?.admin?.role === 'support' ? 'chat' : 'dashboard');
  const [supportAlert, setSupportAlert] = useState(null);

  useEffect(() => {
    connectSocket();
    // Refresh identity from the server so DB changes (username/email/role) show.
    adminMe().then(({ data }) => { if (data?.admin) setAdmin(data.admin); }).catch(() => {});
  }, []);

  // Live "new support request" popup — the socket joins the staff room (admin
  // token), so support agents, managers AND super-admins all get it on mobile.
  useEffect(() => {
    // Only pop the accept prompt for users still WAITING (not on every message
    // once the chat is already accepted).
    const off = onSocket('support:new', (d) => { if (d?.waiting) setSupportAlert({ userId: d?.userId, username: d?.username, body: d?.message?.body || '' }); });
    // Another console accepted it → clear our popup (team hand-off).
    const offClaimed = onSocket('support:claimed', (d) =>
      setSupportAlert((cur) => (cur && cur.userId === d?.userId ? null : cur)));
    return () => { off && off(); offClaimed && offClaimed(); };
  }, []);

  // Accept a live request: the user sees "an agent has joined", and we open the
  // support console for this admin.
  const acceptSupport = async () => {
    const uid = supportAlert?.userId;
    setSupportAlert(null);
    setTab('chat');
    if (uid) { try { await adminSupportAccept(uid); } catch (_) { /* console still opens */ } }
  };
  useEffect(() => {
    if (!supportAlert) return;
    const t = setTimeout(() => setSupportAlert(null), 15000);
    return () => clearTimeout(t);
  }, [supportAlert]);

  const TABS = isSupport ? SUPPORT_TABS : FULL_TABS;
  // If the role resolves to support after mount, snap to an allowed tab.
  useEffect(() => {
    if (isSupport && !SUPPORT_TABS.some((t) => t.key === tab)) setTab('chat');
  }, [isSupport, tab]);

  const logout = () => {
    Alert.alert('Log out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log out', style: 'destructive', onPress: async () => {
          disconnectSocket();
          await clearToken();
          await AsyncStorage.removeItem('user');
          navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
        },
      },
    ]);
  };

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      {/* Header */}
      <LinearGradient colors={['#15032b', 'transparent']} style={s.header}>
        <View>
          <Text style={s.brand}>Hallune <Text style={s.brandAccent}>{isSupport ? 'SUPPORT' : 'ADMIN'}</Text></Text>
          <Text style={s.sub}>{admin.role ? `${admin.role} · ` : ''}{admin.username || 'console'}</Text>
        </View>
        <TouchableOpacity style={s.logout} onPress={logout} activeOpacity={0.8}>
          <Ionicons name="log-out-outline" size={20} color={colors.accent} />
        </TouchableOpacity>
      </LinearGradient>

      {/* Active panel */}
      <View style={s.body}>
        {tab === 'management' && !isSupport && <AdminManagement role={admin.role} />}
        {tab === 'dashboard'  && !isSupport && <AdminDashboard role={admin.role} />}
        {tab === 'analytics'  && !isSupport && <AdminAnalytics />}
        {tab === 'chat'       && <AdminChat />}
        {tab === 'profile'    && <AdminProfile />}
      </View>

      {/* Bottom nav — 4 buttons */}
      <View style={s.nav}>
        <LinearGradient
          colors={['transparent', 'rgba(139,92,246,0.5)', 'transparent']}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
          style={s.navTopLine}
        />
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <TouchableOpacity key={t.key} style={s.navBtn} onPress={() => setTab(t.key)} activeOpacity={0.8}>
              <View style={[s.iconWrap, active && s.iconWrapActive]}>
                <Ionicons name={active ? t.icon : `${t.icon}-outline`} size={21} color={active ? '#c4b5fd' : '#6b6b8a'} />
              </View>
              <Text style={[s.navLabel, active && s.navLabelActive]}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Live new-support-request popup — overlays the whole console */}
      {supportAlert ? (
        <View style={s.pop}>
          <Text style={s.popIco}>🎧</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.popTitle}>New support request{supportAlert.username ? ` · @${supportAlert.username}` : ''}</Text>
            {supportAlert.body ? <Text style={s.popMsg} numberOfLines={2}>{supportAlert.body}</Text> : null}
            <TouchableOpacity onPress={acceptSupport} activeOpacity={0.85} style={s.popAccept}>
              <Text style={s.popAcceptTxt}>Accept &amp; reply →</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity onPress={() => setSupportAlert(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="close" size={18} color="#8a85a4" />
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: {
    paddingTop: Platform.OS === 'ios' ? 56 : 40, paddingBottom: 16, paddingHorizontal: 20,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  brand: { color: '#fff', fontSize: 22, fontWeight: '900', letterSpacing: 2 },
  brandAccent: { color: '#c4b5fd' },
  sub: { color: colors.subtitle, fontSize: 12, marginTop: 2, textTransform: 'capitalize' },
  logout: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: colors.border },
  body: { flex: 1 },
  nav: {
    flexDirection: 'row', backgroundColor: 'rgba(12,8,24,0.98)',
    paddingTop: 8, paddingBottom: Platform.OS === 'ios' ? 26 : 12, paddingHorizontal: 6,
  },
  navTopLine: { position: 'absolute', top: 0, left: 0, right: 0, height: 1 },
  navBtn: { flex: 1, alignItems: 'center', gap: 3 },
  iconWrap: { width: 46, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  iconWrapActive: { backgroundColor: 'rgba(139,92,246,0.16)' },
  navLabel: { color: '#6b6b8a', fontSize: 10, fontWeight: '700' },
  navLabelActive: { color: '#c4b5fd' },
  pop: {
    position: 'absolute', top: Platform.OS === 'ios' ? 100 : 84, left: 12, right: 12, zIndex: 100,
    flexDirection: 'row', alignItems: 'center', gap: 11,
    backgroundColor: '#241b3f', borderWidth: 1, borderColor: 'rgba(139,92,246,0.5)', borderRadius: 15, padding: 13,
    shadowColor: '#7c3aed', shadowOpacity: 0.45, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 12,
  },
  popIco: { fontSize: 20 },
  popTitle: { color: '#fff', fontSize: 13, fontWeight: '800' },
  popMsg: { color: '#b8b2d0', fontSize: 12, marginTop: 2, lineHeight: 16 },
  popCta: { color: '#c4b5fd', fontSize: 11, fontWeight: '700', marginTop: 5 },
  popAccept: { alignSelf: 'flex-start', marginTop: 8, backgroundColor: '#7c3aed', borderRadius: 9, paddingHorizontal: 12, paddingVertical: 6 },
  popAcceptTxt: { color: '#fff', fontSize: 12, fontWeight: '800' },
});
