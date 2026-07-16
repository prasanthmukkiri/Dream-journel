import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView,
  KeyboardAvoidingView, Platform, StatusBar, Alert, ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { submitBugReport, submitFeatureRequest } from '../services/api';
import Stars from '../components/Stars';
import { colors, fontSize, spacing } from '../utils/theme';
import haptics from '../utils/haptics';

// Auto-detected device string, e.g. "Android 14 · Pixel 7 · app v1.0.1".
function detectDevice() {
  let os = Platform.OS === 'ios' ? 'iOS' : Platform.OS === 'android' ? 'Android' : 'Web';
  let model = '', osv = '';
  try {
    const Device = require('expo-device');
    model = Device.modelName || '';
    osv = Device.osVersion || '';
  } catch (_) {}
  const appv = Constants?.expoConfig?.version || '';
  return [`${os}${osv ? ' ' + osv : ''}`, model, appv ? `app v${appv}` : ''].filter(Boolean).join(' · ');
}

// Shared form for "Report a Bug" and "Request a Feature".
export default function FeedbackScreen({ route, navigation }) {
  const type = route.params?.type === 'feature' ? 'feature' : 'bug';
  const isBug = type === 'bug';
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const device = detectDevice();

  // Prefill the reporter's email from their account.
  useEffect(() => {
    AsyncStorage.getItem('user').then((raw) => {
      if (raw) { try { const u = JSON.parse(raw); if (u?.email) setEmail(u.email); } catch (_) {} }
    });
  }, []);

  const cfg = isBug
    ? { title: 'Report a Bug', icon: 'bug', color: '#f87171', placeholderTitle: 'What went wrong?', placeholderBody: 'Steps to reproduce, what you expected, and what happened…', cta: 'Send bug report' }
    : { title: 'Request a Feature', icon: 'bulb', color: '#fbbf24', placeholderTitle: 'What would you love to see?', placeholderBody: 'Describe the feature and why it would help…', cta: 'Send request' };

  const submit = async () => {
    if (title.trim().length < 3) { Alert.alert('Add a title', 'Please give a short summary first.'); return; }
    if (details.trim().length < 5) { Alert.alert('Add a few details', 'Please describe it in a few words so we can help.'); return; }
    haptics.medium();
    setSending(true);
    try {
      if (isBug) await submitBugReport(title.trim(), details.trim(), email.trim(), device);
      else await submitFeatureRequest(title.trim(), details.trim(), email.trim());
      Alert.alert('Thank you!', isBug ? 'Your bug report was sent to our team.' : 'Your idea was sent to our team. We read every one.',
        [{ text: 'OK', onPress: () => navigation.goBack() }]);
    } catch (_) {
      Alert.alert('Could not send', 'Please check your connection and try again.');
    } finally { setSending(false); }
  };

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <LinearGradient colors={['#15032b', 'transparent']} style={s.header}>
        <View style={s.headerRow}>
          <TouchableOpacity onPress={() => { haptics.light(); navigation.goBack(); }} style={s.back}>
            <Ionicons name="chevron-back" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>{cfg.title}</Text>
          <View style={{ width: 38 }} />
        </View>
      </LinearGradient>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <Stars />
          <View style={[s.iconWrap, { backgroundColor: cfg.color + '22' }]}>
            <Ionicons name={cfg.icon} size={26} color={cfg.color} />
          </View>

          <Text style={s.label}>Title</Text>
          <TextInput
            style={s.input}
            placeholder={cfg.placeholderTitle}
            placeholderTextColor={colors.muted}
            value={title}
            onChangeText={setTitle}
            maxLength={100}
          />

          <Text style={s.label}>Details</Text>
          <TextInput
            style={[s.input, s.textarea]}
            placeholder={cfg.placeholderBody}
            placeholderTextColor={colors.muted}
            value={details}
            onChangeText={setDetails}
            multiline
            maxLength={2000}
          />

          <Text style={s.label}>Your email</Text>
          <TextInput
            style={s.input}
            placeholder="you@example.com — so we can follow up"
            placeholderTextColor={colors.muted}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />

          {isBug && (
            <View style={s.deviceRow}>
              <Ionicons name="phone-portrait-outline" size={14} color={colors.muted} />
              <Text style={s.deviceTxt}>{device}</Text>
              <Text style={s.deviceTag}>auto-detected</Text>
            </View>
          )}

          <TouchableOpacity style={s.submit} onPress={submit} disabled={sending} activeOpacity={0.85}>
            <LinearGradient colors={['#7c3aed', '#ec4899']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.submitInner}>
              {sending ? <ActivityIndicator color="#fff" /> : <Text style={s.submitTxt}>{cfg.cta}</Text>}
            </LinearGradient>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { paddingTop: Platform.OS === 'ios' ? 56 : 42, paddingBottom: 10, paddingHorizontal: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  scroll: { padding: 20, paddingBottom: 60 },
  iconWrap: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 20 },
  label: { color: colors.subtitle, fontSize: 12, fontWeight: '800', letterSpacing: 1, marginBottom: 8, marginTop: 12 },
  input: { backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 13, color: colors.text, fontSize: 15, borderWidth: 1, borderColor: 'rgba(139,92,246,0.2)' },
  textarea: { height: 140, textAlignVertical: 'top' },
  deviceRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 14, paddingHorizontal: 4 },
  deviceTxt: { flex: 1, color: colors.subtitle, fontSize: 12.5 },
  deviceTag: { color: colors.muted, fontSize: 10, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  submit: { marginTop: 22, borderRadius: 50, overflow: 'hidden' },
  submitInner: { paddingVertical: 15, alignItems: 'center' },
  submitTxt: { color: '#fff', fontSize: 16, fontWeight: '800' },
});
