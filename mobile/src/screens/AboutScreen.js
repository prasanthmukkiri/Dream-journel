import React from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, Platform, Linking,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import Stars from '../components/Stars';
import { colors, fontSize } from '../utils/theme';
import haptics from '../utils/haptics';

const version = Constants?.expoConfig?.version || '1.0.1';
const build = Constants?.expoConfig?.android?.versionCode || Constants?.expoConfig?.ios?.buildNumber || '2';
// Legal pages live on the web app (up-to-date, DPDP-aware).
const WEB_URL = 'https://hallune.pravshi.com';

export default function AboutScreen({ navigation }) {
  const open = (path) => Linking.openURL(`${WEB_URL}${path}`).catch(() => {});
  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <Stars />
      <LinearGradient colors={['#15032b', 'transparent']} style={s.header}>
        <View style={s.headerRow}>
          <TouchableOpacity onPress={() => { haptics.light(); navigation.goBack(); }} style={s.back}>
            <Ionicons name="chevron-back" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>About</Text>
          <View style={{ width: 38 }} />
        </View>
      </LinearGradient>

      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <View style={s.logoWrap}>
          <LinearGradient colors={['#7c3aed', '#ec4899']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.logo}>
            <Text style={s.logoTxt}>🌙</Text>
          </LinearGradient>
          <Text style={s.brand}>Hallune</Text>
          <Text style={s.tagline}>Record, visualise, and share your dreams.</Text>
          <Text style={s.version}>Version {version} · Build {build}</Text>
        </View>

        <View style={s.card}>
          <TouchableOpacity style={s.linkRow} onPress={() => open('/privacy')}>
            <Ionicons name="shield-checkmark-outline" size={19} color={colors.accent} />
            <Text style={s.linkTxt}>Privacy Policy</Text>
            <Ionicons name="open-outline" size={16} color={colors.muted} />
          </TouchableOpacity>
          <TouchableOpacity style={s.linkRow} onPress={() => open('/terms')}>
            <Ionicons name="document-text-outline" size={19} color={colors.accent} />
            <Text style={s.linkTxt}>Terms of Service</Text>
            <Ionicons name="open-outline" size={16} color={colors.muted} />
          </TouchableOpacity>
        </View>

        <Text style={s.credit}>Made with love for dreamers everywhere. ✨</Text>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { paddingTop: Platform.OS === 'ios' ? 56 : 42, paddingBottom: 10, paddingHorizontal: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  scroll: { padding: 20, paddingBottom: 60, alignItems: 'center' },
  logoWrap: { alignItems: 'center', marginTop: 20, marginBottom: 30 },
  logo: { width: 90, height: 90, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginBottom: 16, shadowColor: '#a855f7', shadowOpacity: 0.6, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 10 },
  logoTxt: { fontSize: 44 },
  brand: { color: '#fff', fontSize: 30, fontWeight: '900', letterSpacing: 4 },
  tagline: { color: colors.subtitle, fontSize: 14, marginTop: 8, textAlign: 'center' },
  version: { color: colors.muted, fontSize: 12, marginTop: 12 },
  card: { alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.045)', borderRadius: 16, paddingHorizontal: 16, borderWidth: 1, borderColor: 'rgba(139,92,246,0.14)' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)' },
  linkTxt: { flex: 1, color: colors.text, fontSize: fontSize.md, fontWeight: '600' },
  credit: { color: colors.muted, fontSize: 13, marginTop: 30, textAlign: 'center' },
});
