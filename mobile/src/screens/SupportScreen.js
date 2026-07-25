import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity, ActivityIndicator,
  ScrollView, FlatList, StatusBar, Platform, KeyboardAvoidingView, Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Stars from '../components/Stars';
import { submitRating, submitBugReport } from '../services/api';
import { colors } from '../utils/theme';
import haptics from '../utils/haptics';
import SupportChatTab from '../components/SupportChatTab';

const TABS = [
  { key: 'rate', label: 'Rate', icon: 'star' },
  { key: 'bug',  label: 'Report bug', icon: 'bug' },
  { key: 'chat', label: 'Support', icon: 'chatbubbles' },
];

export default function SupportScreen({ navigation, route }) {
  const [tab, setTab] = useState(route.params?.tab || 'rate');

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" />
      <Stars />
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => navigation.goBack()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={22} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Help & Support</Text>
        <View style={{ width: 38 }} />
      </View>

      {/* Unified segmented control — one track with a filled active segment,
          so the three options read as a clean group instead of cramped pills. */}
      <View style={s.segRow}>
        {TABS.map((t) => {
          const on = tab === t.key;
          return (
            <TouchableOpacity key={t.key} style={[s.seg, on && s.segActive]} onPress={() => { haptics.select(); setTab(t.key); }} activeOpacity={0.8}>
              <Ionicons name={on ? t.icon : `${t.icon}-outline`} size={15} color={on ? '#fff' : colors.subtitle} />
              <Text style={[s.segTxt, on && s.segTxtActive]} numberOfLines={1}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {tab === 'rate' && <RateTab />}
      {tab === 'bug'  && <BugTab />}
      {tab === 'chat' && <SupportChatTab />}
    </View>
  );
}

// ── Rate ───────────────────────────────────────────────────────────────────
function RateTab() {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (!rating) return;
    setBusy(true);
    try { await submitRating(rating, comment.trim()); setDone(true); }
    catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed to submit'); }
    finally { setBusy(false); }
  };

  if (done) return (
    <View style={s.center}>
      <Ionicons name="heart" size={48} color="#ec4899" />
      <Text style={s.thanks}>Thank you for the love!</Text>
      <Text style={s.thanksSub}>Your rating helps Hallune grow.</Text>
    </View>
  );

  return (
    <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
      <Text style={s.h}>How's your Hallune experience?</Text>
      <View style={s.stars}>
        {[1, 2, 3, 4, 5].map((n) => (
          <TouchableOpacity key={n} onPress={() => { haptics.select(); setRating(n); }} activeOpacity={0.7}>
            <Ionicons name={n <= rating ? 'star' : 'star-outline'} size={40} color={n <= rating ? '#fbbf24' : colors.muted} style={{ marginHorizontal: 4 }} />
          </TouchableOpacity>
        ))}
      </View>
      <TextInput style={s.area} placeholder="Tell us more (optional)…" placeholderTextColor={colors.muted} value={comment} onChangeText={setComment} multiline maxLength={1000} />
      <PrimaryBtn label="Submit rating" busy={busy} disabled={!rating} onPress={submit} />
    </ScrollView>
  );
}

// ── Bug report ───────────────────────────────────────────────────────────────
function BugTab() {
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (desc.trim().length < 5) { Alert.alert('Hold on', 'Please describe the bug (at least 5 characters).'); return; }
    setBusy(true);
    try { await submitBugReport(title.trim(), desc.trim()); setDone(true); }
    catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed to submit'); }
    finally { setBusy(false); }
  };

  if (done) return (
    <View style={s.center}>
      <Ionicons name="checkmark-circle" size={48} color={colors.success} />
      <Text style={s.thanks}>Report sent!</Text>
      <Text style={s.thanksSub}>Our team will look into it.</Text>
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
        <Text style={s.h}>Found something broken?</Text>
        <TextInput style={s.input} placeholder="Short title (optional)" placeholderTextColor={colors.muted} value={title} onChangeText={setTitle} maxLength={140} />
        <TextInput style={s.area} placeholder="What happened? Steps to reproduce…" placeholderTextColor={colors.muted} value={desc} onChangeText={setDesc} multiline maxLength={4000} />
        <PrimaryBtn label="Send report" busy={busy} onPress={submit} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const PrimaryBtn = ({ label, busy, disabled, onPress }) => (
  <TouchableOpacity style={[s.btn, (disabled || busy) && { opacity: 0.5 }]} onPress={onPress} disabled={busy || disabled} activeOpacity={0.85}>
    <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.btnGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
      {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnTxt}>{label}</Text>}
    </LinearGradient>
  </TouchableOpacity>
);

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(139,92,246,0.12)' },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  segRow: { flexDirection: 'row', gap: 4, marginHorizontal: 16, marginVertical: 14, padding: 4, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  seg: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 10 },
  segActive: { backgroundColor: '#7c3aed' },
  segTxt: { color: colors.subtitle, fontWeight: '700', fontSize: 12.5 },
  segTxtActive: { color: '#fff' },
  pad: { padding: 20 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 30 },
  h: { color: '#fff', fontSize: 18, fontWeight: '800', textAlign: 'center', marginBottom: 18 },
  stars: { flexDirection: 'row', justifyContent: 'center', marginBottom: 22 },
  input: { backgroundColor: colors.card, borderRadius: 12, paddingHorizontal: 14, height: 48, color: '#fff', borderWidth: 1, borderColor: colors.border, marginBottom: 12, fontSize: 14 },
  area: { backgroundColor: colors.card, borderRadius: 12, padding: 14, minHeight: 110, color: '#fff', borderWidth: 1, borderColor: colors.border, textAlignVertical: 'top', fontSize: 14 },
  btn: { borderRadius: 50, overflow: 'hidden', marginTop: 18 },
  btnGrad: { alignItems: 'center', paddingVertical: 15 },
  btnTxt: { color: '#fff', fontSize: 15, fontWeight: '800' },
  thanks: { color: '#fff', fontSize: 20, fontWeight: '900', marginTop: 6 },
  thanksSub: { color: colors.subtitle, fontSize: 13, textAlign: 'center' },
  bubbleRow: { marginVertical: 4, flexDirection: 'row' },
  right: { justifyContent: 'flex-end' },
  left: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '80%', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 9 },
  mine: { backgroundColor: '#7c3aed', borderBottomRightRadius: 4 },
  other: { backgroundColor: 'rgba(255,255,255,0.08)', borderBottomLeftRadius: 4 },
  author: { color: '#c4b5fd', fontSize: 11, fontWeight: '700', marginBottom: 2 },
  bubbleTxt: { color: '#fff', fontSize: 14, lineHeight: 19 },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.hairline },
  chatInput: { flex: 1, backgroundColor: colors.card, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, color: '#fff', maxHeight: 100, borderWidth: 1, borderColor: colors.border },
  sendBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#7c3aed', alignItems: 'center', justifyContent: 'center' },
});
