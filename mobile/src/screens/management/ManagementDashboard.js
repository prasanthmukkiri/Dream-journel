import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TextInput, TouchableOpacity, RefreshControl, Alert } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { adminDashboard, adminSubmitStaffReport } from '../../services/api';
import { colors } from '../../utils/theme';
import ErrorRetry from '../../components/ErrorRetry';

const StatCard = ({ icon, label, value, tint }) => (
  <View style={s.stat}>
    <LinearGradient colors={[`${tint}33`, 'transparent']} style={StyleSheet.absoluteFill} />
    <Ionicons name={icon} size={18} color={tint} />
    <Text style={s.statVal}>{value}</Text>
    <Text style={s.statLabel}>{label}</Text>
  </View>
);

const TYPES = [['feature', 'Feature'], ['bug', 'Bug'], ['other', 'Other']];

export default function ManagementDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [type, setType] = useState('feature');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try { const { data } = await adminDashboard(); setData(data); }
    catch (_) { setError(true); } finally { setLoading(false); setRefreshing(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    if (body.trim().length < 3) { Alert.alert('Hold on', 'Please describe your report.'); return; }
    setSending(true);
    try { await adminSubmitStaffReport(type, title.trim(), body.trim()); setTitle(''); setBody(''); Alert.alert('Sent', 'Your report was sent to the admins.'); }
    catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed to send'); }
    finally { setSending(false); }
  };

  if (loading) return <View style={s.center}><ActivityIndicator color="#a855f7" /></View>;
  if (!data) return <ErrorRetry onRetry={() => { setLoading(true); load(); }} message={error ? "Couldn't load the dashboard — check your connection." : 'No data.'} />;
  const t = data?.totals || {};

  return (
    <ScrollView contentContainerStyle={s.scroll} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor="#a855f7" />}>
      <View style={s.grid}>
        <StatCard icon="people"     label="Total users" value={t.total_users ?? '—'}  tint="#a855f7" />
        <StatCard icon="person-add" label="New (7d)"    value={t.new_users_7d ?? '—'} tint="#22d3ee" />
        <StatCard icon="cloud"      label="Dreams"      value={t.total_dreams ?? '—'} tint="#ec4899" />
        <StatCard icon="earth"      label="Public"      value={t.public_dreams ?? '—'} tint="#34d399" />
        <StatCard icon="star"       label="Rating"      value={`${data?.ratings?.average ?? '0'}★`} tint="#fbbf24" />
        <StatCard icon="ban"        label="Banned"      value={t.banned_users ?? 0}   tint="#fb7185" />
      </View>

      {/* Report to admin */}
      <View style={s.card}>
        <Text style={s.cardTitle}>Report to admins</Text>
        <Text style={s.cardSub}>Request a feature or flag a bug for the admin team.</Text>
        <View style={s.typeRow}>
          {TYPES.map(([k, label]) => (
            <TouchableOpacity key={k} style={[s.typePill, type === k && s.typeActive]} onPress={() => setType(k)} activeOpacity={0.8}>
              <Text style={[s.typeTxt, type === k && s.typeTxtActive]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TextInput style={s.input} placeholder="Title (optional)" placeholderTextColor={colors.muted} value={title} onChangeText={setTitle} maxLength={140} />
        <TextInput style={[s.input, s.area]} placeholder="Describe it…" placeholderTextColor={colors.muted} value={body} onChangeText={setBody} multiline maxLength={4000} />
        <TouchableOpacity style={s.btn} onPress={submit} disabled={sending} activeOpacity={0.85}>
          <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.btnGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
            {sending ? <ActivityIndicator color="#fff" /> : <><Ionicons name="send" size={15} color="#fff" /><Text style={s.btnTxt}>Send to admins</Text></>}
          </LinearGradient>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: 16, paddingBottom: 30 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { width: '31.5%', backgroundColor: colors.card, borderRadius: 16, padding: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  statVal: { color: '#fff', fontSize: 22, fontWeight: '900', marginTop: 6 },
  statLabel: { color: colors.subtitle, fontSize: 11, marginTop: 1 },
  card: { backgroundColor: colors.card, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: colors.border, marginTop: 14 },
  cardTitle: { color: '#fff', fontSize: 15, fontWeight: '800' },
  cardSub: { color: colors.subtitle, fontSize: 12, marginTop: 3, marginBottom: 12 },
  typeRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  typePill: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: colors.border },
  typeActive: { backgroundColor: 'rgba(139,92,246,0.25)', borderColor: colors.borderBright },
  typeTxt: { color: colors.subtitle, fontWeight: '700', fontSize: 12 },
  typeTxtActive: { color: '#fff' },
  input: { backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, color: '#fff', borderWidth: 1, borderColor: colors.border, marginBottom: 10, fontSize: 14 },
  area: { minHeight: 90, textAlignVertical: 'top' },
  btn: { borderRadius: 50, overflow: 'hidden', marginTop: 2 },
  btnGrad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 13 },
  btnTxt: { color: '#fff', fontSize: 14, fontWeight: '800' },
});
