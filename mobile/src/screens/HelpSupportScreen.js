import React from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, Platform, Linking, Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Stars from '../components/Stars';
import { API_BASE_URL, deleteAccount } from '../services/api';
import { clearToken } from '../utils/tokenStore';
import { colors, fontSize } from '../utils/theme';
import haptics from '../utils/haptics';

const SUPPORT_EMAIL = 'support@echodream.app';

const Row = ({ icon, label, sub, color, danger, onPress, external }) => (
  <TouchableOpacity style={r.row} onPress={() => { haptics.select(); onPress(); }} activeOpacity={0.75}>
    <View style={[r.box, { backgroundColor: (danger ? '#f87171' : (color || colors.accent)) + '22' }]}>
      <Ionicons name={icon} size={18} color={danger ? '#f87171' : (color || colors.accent)} />
    </View>
    <View style={{ flex: 1 }}>
      <Text style={[r.lbl, danger && { color: '#f87171' }]}>{label}</Text>
      {sub ? <Text style={r.sub}>{sub}</Text> : null}
    </View>
    <Ionicons name={external ? 'open-outline' : 'chevron-forward'} size={16} color={colors.subtitle} />
  </TouchableOpacity>
);

export default function HelpSupportScreen({ navigation }) {
  const openUrl = (path) => Linking.openURL(`${API_BASE_URL}${path}`).catch(() => {});

  const contact = () => {
    Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('ECHO Support')}`)
      .catch(() => Alert.alert('Email us', `Reach us at ${SUPPORT_EMAIL}`));
  };

  const doDelete = () => Alert.alert(
    'Delete Account',
    'This permanently deletes your dreams, messages, and all your data. This cannot be undone.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete Forever', style: 'destructive', onPress: async () => {
        try { await deleteAccount(); } catch (_) {}
        await clearToken(); await AsyncStorage.removeItem('user');
        navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
      } },
    ]
  );

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <Stars />
      <LinearGradient colors={['#15032b', 'transparent']} style={s.header}>
        <View style={s.headerRow}>
          <TouchableOpacity onPress={() => { haptics.light(); navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs'); }} style={s.back}>
            <Ionicons name="chevron-back" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Help & Support</Text>
          <View style={{ width: 38 }} />
        </View>
      </LinearGradient>

      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <Text style={s.hint}>Most answers are here — no need to wait on an email.</Text>

        <Text style={s.section}>GET HELP</Text>
        <View style={s.card}>
          <Row icon="headset-outline" label="Customer Support" sub="Instant answers — or chat with our team" color="#a855f7" onPress={() => navigation.navigate('Support', { tab: 'chat' })} />
          <Row icon="help-circle-outline" label="FAQs" sub="Quick answers to common questions" onPress={() => navigation.navigate('Faq')} />
          <Row icon="mail-outline" label="Email Support" sub="Prefer email? Write to us directly" color="#22d3ee" onPress={contact} external />
        </View>

        <Text style={s.section}>SHARE FEEDBACK</Text>
        <View style={s.card}>
          <Row icon="bug-outline" label="Report a Bug" sub="Something not working right?" color="#f87171" onPress={() => navigation.navigate('Feedback', { type: 'bug' })} />
          <Row icon="bulb-outline" label="Request a Feature" sub="Tell us what you'd love to see" color="#fbbf24" onPress={() => navigation.navigate('Feedback', { type: 'feature' })} />
        </View>

        <Text style={s.section}>LEGAL</Text>
        <View style={s.card}>
          <Row icon="shield-checkmark-outline" label="Privacy Policy" onPress={() => openUrl('/api/legal/privacy')} external />
          <Row icon="document-text-outline" label="Terms of Service" onPress={() => openUrl('/api/legal/terms')} external />
          <Row icon="information-circle-outline" label="About" sub="Version & credits" onPress={() => navigation.navigate('About')} />
        </View>

        <Text style={s.section}>ACCOUNT</Text>
        <View style={s.card}>
          <Row icon="trash-outline" label="Delete Account" sub="Permanently delete everything" danger onPress={doDelete} />
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const r = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)', gap: 14 },
  box: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  lbl: { color: colors.text, fontSize: fontSize.md, fontWeight: '600' },
  sub: { color: colors.subtitle, fontSize: fontSize.xs, marginTop: 2 },
});

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { paddingTop: Platform.OS === 'ios' ? 56 : 42, paddingBottom: 10, paddingHorizontal: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  scroll: { paddingHorizontal: 16, paddingTop: 10 },
  hint: { color: colors.subtitle, fontSize: 13, textAlign: 'center', marginVertical: 10 },
  section: { color: colors.subtitle, fontSize: 10, fontWeight: '800', letterSpacing: 1.8, marginTop: 22, marginBottom: 8, opacity: 0.75 },
  card: { backgroundColor: 'rgba(255,255,255,0.045)', borderRadius: 18, paddingHorizontal: 14, borderWidth: 1, borderColor: 'rgba(139,92,246,0.14)' },
});
