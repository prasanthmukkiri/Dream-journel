import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Switch, Alert, ActivityIndicator, Platform, StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image as FastImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { logout, deleteAccount, getUserSettings, updateUserSettings } from '../services/api';
import { disconnectSocket } from '../services/socket';
import Stars from '../components/Stars';
import { colors, fontSize, spacing, borderRadius } from '../utils/theme';
import haptics from '../utils/haptics';
import { clearToken } from '../utils/tokenStore';

const ZODIAC = [
  { sign: 'Capricorn', lo: 1222, hi: 9999, emoji: '♑' }, { sign: 'Aquarius', lo: 120, hi: 218, emoji: '♒' },
  { sign: 'Pisces', lo: 219, hi: 320, emoji: '♓' }, { sign: 'Aries', lo: 321, hi: 419, emoji: '♈' },
  { sign: 'Taurus', lo: 420, hi: 520, emoji: '♉' }, { sign: 'Gemini', lo: 521, hi: 620, emoji: '♊' },
  { sign: 'Cancer', lo: 621, hi: 722, emoji: '♋' }, { sign: 'Leo', lo: 723, hi: 822, emoji: '♌' },
  { sign: 'Virgo', lo: 823, hi: 922, emoji: '♍' }, { sign: 'Libra', lo: 923, hi: 1022, emoji: '♎' },
  { sign: 'Scorpio', lo: 1023, hi: 1121, emoji: '♏' }, { sign: 'Sagittarius', lo: 1122, hi: 1221, emoji: '♐' },
];
const getZodiac = (dob) => {
  if (!dob) return null;
  const d = new Date(dob);
  const md = (d.getMonth() + 1) * 100 + d.getDate();
  return ZODIAC.find(z => md >= z.lo && md <= z.hi) || ZODIAC[0];
};

const Row = ({ icon, label, sub, onPress, right, danger, col }) => (
  <TouchableOpacity style={r.row} onPress={onPress ? () => { haptics.select(); onPress(); } : undefined} activeOpacity={onPress ? 0.7 : 1}>
    <View style={[r.box, danger && r.boxD, col && { backgroundColor: col + '22' }]}>
      <Ionicons name={icon} size={18} color={danger ? '#f87171' : (col || colors.accent)} />
    </View>
    <View style={r.body}>
      <Text style={[r.lbl, danger && { color: '#f87171' }]}>{label}</Text>
      {sub ? <Text style={r.sub}>{sub}</Text> : null}
    </View>
    {right || (onPress ? <Ionicons name="chevron-forward" size={16} color={colors.subtitle} /> : null)}
  </TouchableOpacity>
);

const Section = ({ title }) => (
  <Text style={s.sectionTitle}>{title}</Text>
);

export default function SettingsScreen({ navigation }) {
  const [user, setUser] = useState(null);
  // Privacy/preference toggles — loaded from & saved to the backend.
  const [prefs, setPrefs] = useState({ push_enabled: true, public_profile: true, show_in_feed: true, allow_matches: true });

  useEffect(() => {
    AsyncStorage.getItem('user').then(raw => {
      if (raw) setUser(JSON.parse(raw));
    });
    getUserSettings().then(({ data }) => { if (data?.settings) setPrefs(data.settings); }).catch(() => {});
  }, []);

  // Optimistic toggle + persist; revert on failure.
  const setPref = async (key, value) => {
    haptics.select();
    const prev = prefs;
    setPrefs((p) => ({ ...p, [key]: value }));
    try { await updateUserSettings({ [key]: value }); }
    catch (_) { setPrefs(prev); }
  };

  const zodiac = getZodiac(user?.dob);

  const doLogout = () => Alert.alert('Logout', 'Are you sure?', [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Logout', style: 'destructive', onPress: async () => {
        try { await logout(); } catch (_) {}
        disconnectSocket();
        await clearToken(); await AsyncStorage.removeItem('user');
        navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
      }
    },
  ]);

  const doDelete = () => Alert.alert('Delete Account', 'This permanently deletes all your dreams and data.', [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Delete Forever', style: 'destructive', onPress: async () => {
        try { await deleteAccount(); } catch (_) {}
        await clearToken(); await AsyncStorage.removeItem('user');
        navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
      }
    },
  ]);

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" />
      <Stars />

      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity
          style={s.backBtn}
          onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs')}
          activeOpacity={0.7}
        >
          <Ionicons name="chevron-back" size={22} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Settings</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scroll}>

        {/* Profile summary card */}
        <TouchableOpacity
          style={s.profileCard}
          activeOpacity={0.85}
          onPress={() => { haptics.select(); navigation.navigate('EditProfile'); }}
        >
          <LinearGradient colors={['#7c3aed', '#ec4899']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.profileRing}>
            <FastImage
              source={{ uri: user?.avatar_url || `https://api.dicebear.com/7.x/thumbs/png?seed=${user?.username || 'me'}` }}
              style={s.profileAvatar}
            />
          </LinearGradient>
          <View style={{ flex: 1 }}>
            <Text style={s.profileName}>{user?.full_name || user?.username || 'Dreamer'}</Text>
            <Text style={s.profileMeta}>@{user?.username || 'you'}{zodiac ? `  ·  ${zodiac.emoji} ${zodiac.sign}` : ''}</Text>
          </View>
          <View style={s.editPill}>
            <Text style={s.editPillTxt}>Edit</Text>
          </View>
        </TouchableOpacity>

        <Section title="PERSONAL" />
        <View style={s.card}>
          <Row
            icon="person-outline"
            label="Personal Information"
            sub="Height, weight, sex, country & more"
            col="#8b5cf6"
            onPress={() => navigation.navigate('CompleteProfile', { required: false })}
          />
          <Row
            icon="sparkles-outline"
            label="Zodiac Sign"
            sub={zodiac ? `${zodiac.emoji} ${zodiac.sign}` : 'Set your date of birth first'}
          />
        </View>

        <Section title="ACCOUNT" />
        <View style={s.card}>
          <Row
            icon="diamond-outline"
            label="Premium +"
            sub="Unlimited AI dreams & HD videos"
            col="#f97316"
            onPress={() => Alert.alert('Premium+', 'Coming soon!')}
          />
          <Row
            icon="lock-closed-outline"
            label="Change Password"
            sub="Reset via an emailed code"
            onPress={() => navigation.navigate('ForgotPassword')}
          />
          <Row
            icon="notifications-outline"
            label="Notifications"
            sub="Push alerts for follows, matches & messages"
            right={<Switch value={!!prefs.push_enabled} onValueChange={(v) => setPref('push_enabled', v)} trackColor={{ false: '#333', true: '#8b5cf6' }} thumbColor="#fff" ios_backgroundColor="#333" />}
          />
          <Row
            icon="bar-chart-outline"
            label="My Dream Report"
            sub="Sleep patterns & analytics"
            onPress={() => Alert.alert('Dream Report', 'Analytics coming soon.')}
          />
        </View>

        <Section title="PUBLIC SETTINGS" />
        <View style={s.card}>
          <Row
            icon="earth-outline"
            label="Public Profile"
            sub="Others can discover you in search & on the globe"
            right={<Switch value={!!prefs.public_profile} onValueChange={(v) => setPref('public_profile', v)} trackColor={{ false: '#333', true: '#8b5cf6' }} thumbColor="#fff" ios_backgroundColor="#333" />}
          />
          <Row
            icon="eye-outline"
            label="Show in Dream Feed"
            sub="Your public dreams appear in others' feeds"
            right={<Switch value={!!prefs.show_in_feed} onValueChange={(v) => setPref('show_in_feed', v)} trackColor={{ false: '#333', true: '#8b5cf6' }} thumbColor="#fff" ios_backgroundColor="#333" />}
          />
          <Row
            icon="people-outline"
            label="Allow Dream Matches"
            sub="Match & connect with similar dreamers"
            right={<Switch value={!!prefs.allow_matches} onValueChange={(v) => setPref('allow_matches', v)} trackColor={{ false: '#333', true: '#8b5cf6' }} thumbColor="#fff" ios_backgroundColor="#333" />}
          />
        </View>

        <Section title="PRIVACY" />
        <View style={s.card}>
          <Row icon="shield-outline" label="Privacy Policy" onPress={() => Alert.alert('Privacy', 'We never sell your data.')} />
          <Row icon="finger-print-outline" label="Data & Privacy" sub="Download or delete your data" onPress={() => Alert.alert('Data', 'Email support@echodream.app')} />
        </View>

        <Section title="SUPPORT" />
        <View style={s.card}>
          <Row icon="chatbubbles-outline" label="Contact Support" sub="Chat with the ECHO team" onPress={() => navigation.navigate('Support', { tab: 'chat' })} />
          <Row icon="bug-outline" label="Report a Bug" col="#f87171" onPress={() => navigation.navigate('Support', { tab: 'bug' })} />
          <Row icon="star-outline" label="Rate ECHO" col="#fbbf24" onPress={() => navigation.navigate('Support', { tab: 'rate' })} />
          <Row icon="information-circle-outline" label="App Version" sub="1.0.0 (Build 1)" />
        </View>

        <Section title="DANGER ZONE" />
        <View style={s.card}>
          <Row icon="log-out-outline" label="Logout" danger onPress={doLogout} />
          <Row icon="trash-outline" label="Delete Account" sub="Permanently delete everything" danger onPress={doDelete} />
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const r = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)', gap: 14 },
  box: { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(139,92,246,0.12)', alignItems: 'center', justifyContent: 'center' },
  boxD: { backgroundColor: 'rgba(248,113,113,0.12)' },
  body: { flex: 1 },
  lbl: { color: colors.text, fontSize: fontSize.md, fontWeight: '600' },
  sub: { color: colors.subtitle, fontSize: fontSize.xs, marginTop: 2 },
});

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(139,92,246,0.12)' },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#fff', fontSize: fontSize.lg, fontWeight: '900' },
  scroll: { paddingHorizontal: 16, paddingTop: 14 },
  sectionTitle: { color: colors.subtitle, fontSize: 10, fontWeight: '800', letterSpacing: 1.8, marginTop: 24, marginBottom: 8, opacity: 0.75 },
  card: { backgroundColor: 'rgba(255,255,255,0.045)', borderRadius: 18, paddingHorizontal: 14, borderWidth: 1, borderColor: 'rgba(139,92,246,0.14)' },

  profileCard: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: 'rgba(139,92,246,0.1)', borderRadius: 20, padding: 14,
    borderWidth: 1, borderColor: 'rgba(139,92,246,0.28)',
  },
  profileRing: { width: 60, height: 60, borderRadius: 30, padding: 2.5, shadowColor: '#a855f7', shadowOpacity: 0.6, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 8 },
  profileAvatar: { width: '100%', height: '100%', borderRadius: 28 },
  profileName: { color: '#fff', fontSize: fontSize.lg, fontWeight: '900' },
  profileMeta: { color: colors.subtitle, fontSize: fontSize.xs, marginTop: 3 },
  editPill: { backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: borderRadius.full, paddingHorizontal: 16, paddingVertical: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
  editPillTxt: { color: '#fff', fontSize: fontSize.sm, fontWeight: '800' },
});
