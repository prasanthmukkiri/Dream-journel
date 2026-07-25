import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, StatusBar, Platform, Alert } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearToken } from '../../utils/tokenStore';
import { connectSocket, disconnectSocket } from '../../services/socket';
import { adminMe } from '../../services/api';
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

  useEffect(() => {
    connectSocket();
    // Refresh identity from the server so DB changes (username/email/role) show.
    adminMe().then(({ data }) => { if (data?.admin) setAdmin(data.admin); }).catch(() => {});
  }, []);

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
});
