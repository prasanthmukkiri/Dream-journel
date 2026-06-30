import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TextInput, TouchableOpacity, ActivityIndicator,
  Modal, ScrollView, Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { adminGetUsers, adminGetUser, adminBanUser, adminUnbanUser, adminCreateUser } from '../../services/api';
import { colors } from '../../utils/theme';
import ErrorRetry from '../../components/ErrorRetry';

const STATUS_TINT = { active: '#34d399', temp_banned: '#fbbf24', perm_banned: '#f87171' };

// Management team: can generate users and issue TEMPORARY bans only.
export default function ManagementUsers() {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [detail, setDetail] = useState(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async (q = '') => {
    setLoading(true); setLoadErr(false);
    try { const { data } = await adminGetUsers(q, 1); setUsers(data.users || []); setPage(1); setHasMore(!!data.hasMore); }
    catch (_) { setLoadErr(true); } finally { setLoading(false); }
  }, []);
  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore || loading) return;
    setLoadingMore(true);
    try { const next = page + 1; const { data } = await adminGetUsers(search, next); setUsers((p) => [...p, ...(data.users || [])]); setPage(next); setHasMore(!!data.hasMore); }
    catch (_) {} finally { setLoadingMore(false); }
  }, [loadingMore, hasMore, loading, page, search]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setTimeout(() => load(search), 350); return () => clearTimeout(t); }, [search]);

  const openDetail = async (u) => {
    setDetail({ loading: true, user: u });
    try { const { data } = await adminGetUser(u.id); setDetail({ ...data }); } catch (_) { setDetail({ user: u, counts: {} }); }
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={s.searchRow}>
        <View style={s.searchBox}>
          <Ionicons name="search" size={16} color={colors.subtitle} />
          <TextInput style={s.searchInput} placeholder="Search users…" placeholderTextColor={colors.muted} value={search} onChangeText={setSearch} autoCapitalize="none" />
        </View>
        <TouchableOpacity style={s.addBtn} onPress={() => setCreating(true)} activeOpacity={0.85}>
          <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.addGrad}><Ionicons name="person-add" size={18} color="#fff" /></LinearGradient>
        </TouchableOpacity>
      </View>

      {loading ? <View style={s.center}><ActivityIndicator color="#a855f7" /></View> : (
        <FlatList
          data={users}
          keyExtractor={(u) => u.id}
          contentContainerStyle={{ padding: 16, paddingTop: 4 }}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          ListFooterComponent={loadingMore ? <ActivityIndicator color="#a855f7" style={{ marginVertical: 16 }} /> : null}
          ListEmptyComponent={loadErr ? <ErrorRetry onRetry={() => load(search)} /> : <Text style={s.dim}>No users found.</Text>}
          renderItem={({ item }) => (
            <TouchableOpacity style={s.row} onPress={() => openDetail(item)} activeOpacity={0.75}>
              <View style={s.avatar}><Text style={s.avatarTxt}>{(item.username || '?')[0].toUpperCase()}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={s.name} numberOfLines={1}>@{item.username}</Text>
                <Text style={s.meta} numberOfLines={1}>{item.email || 'no email'} · {item.dream_count} dreams</Text>
              </View>
              <View style={[s.dot, { backgroundColor: STATUS_TINT[item.account_status] || '#6b6b8a' }]} />
            </TouchableOpacity>
          )}
        />
      )}

      <DetailModal detail={detail} onClose={() => setDetail(null)} onChanged={() => load(search)} />
      <CreateModal visible={creating} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); load(); }} />
    </View>
  );
}

function DetailModal({ detail, onClose, onChanged }) {
  const [busy, setBusy] = useState(false);
  if (!detail) return null;
  const u = detail.user || {};
  const act = async (fn) => { setBusy(true); try { await fn(); onChanged(); onClose(); } catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed'); } finally { setBusy(false); } };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.modalWrap}>
        <View style={s.sheet}>
          <View style={s.handle} />
          {detail.loading ? <ActivityIndicator color="#a855f7" style={{ marginVertical: 30 }} /> : (
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={s.sheetName}>@{u.username}</Text>
              <Text style={s.sheetMeta}>{u.email} · {u.account_status?.replace('_', ' ')}</Text>
              <View style={s.countRow}>
                <Count n={detail.counts?.dreams ?? u.dream_count ?? 0} label="Dreams" />
                <Count n={detail.counts?.followers ?? 0} label="Followers" />
                <Count n={detail.counts?.reports_against ?? 0} label="Reports" />
              </View>
              <Text style={s.section}>Moderation <Text style={s.sectionNote}>(management: temporary bans only)</Text></Text>
              <View style={s.actGrid}>
                {u.account_status === 'active' ? (
                  <ActBtn icon="time" color="#fbbf24" label="Temp ban 7 days" disabled={busy} onPress={() => act(() => adminBanUser(u.id, 'temp', 7, 'Policy violation'))} />
                ) : (
                  <ActBtn icon="checkmark-circle" color="#34d399" label="Unban" disabled={busy} onPress={() => act(() => adminUnbanUser(u.id))} />
                )}
              </View>
              <Text style={s.lockNote}>Permanent bans, AI limits and deletion are admin-only.</Text>
            </ScrollView>
          )}
          <TouchableOpacity style={s.closeBtn} onPress={onClose}><Text style={s.closeTxt}>Close</Text></TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

function CreateModal({ visible, onClose, onCreated }) {
  const [f, setF] = useState({ username: '', email: '', password: '', fullName: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((p) => ({ ...p, [k]: k === 'username' ? v.toLowerCase().replace(/[^a-z0-9_]/g, '') : v }));
  const submit = async () => {
    setBusy(true);
    try { await adminCreateUser({ ...f, username: f.username.toLowerCase() }); setF({ username: '', email: '', password: '', fullName: '' }); onCreated(); }
    catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed'); } finally { setBusy(false); }
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.modalWrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.sheet}>
          <View style={s.handle} />
          <Text style={s.sheetName}>Generate user</Text>
          {['fullName', 'username', 'email', 'password'].map((k) => (
            <TextInput key={k} style={s.input} placeholder={k === 'fullName' ? 'Full name' : k} placeholderTextColor={colors.muted}
              value={f[k]} onChangeText={set(k)} autoCapitalize={k === 'fullName' ? 'words' : 'none'} secureTextEntry={k === 'password'} />
          ))}
          <TouchableOpacity style={s.createBtn} onPress={submit} disabled={busy} activeOpacity={0.85}>
            <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.createGrad}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={s.createTxt}>Create user</Text>}</LinearGradient>
          </TouchableOpacity>
          <TouchableOpacity style={s.closeBtn} onPress={onClose}><Text style={s.closeTxt}>Cancel</Text></TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const Count = ({ n, label }) => (<View style={s.count}><Text style={s.countN}>{n}</Text><Text style={s.countL}>{label}</Text></View>);
const ActBtn = ({ icon, color, label, onPress, disabled }) => (
  <TouchableOpacity style={[s.actBtn, { borderColor: `${color}55` }]} onPress={onPress} disabled={disabled} activeOpacity={0.8}>
    <Ionicons name={icon} size={18} color={color} /><Text style={[s.actTxt, { color }]}>{label}</Text>
  </TouchableOpacity>
);

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  dim: { color: colors.subtitle, fontSize: 13, textAlign: 'center', marginTop: 30 },
  searchRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.card, borderRadius: 14, paddingHorizontal: 12, height: 44, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, color: '#fff', fontSize: 14 },
  addBtn: { borderRadius: 14, overflow: 'hidden' },
  addGrad: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(139,92,246,0.25)', alignItems: 'center', justifyContent: 'center' },
  avatarTxt: { color: '#c4b5fd', fontWeight: '900', fontSize: 16 },
  name: { color: '#fff', fontSize: 14, fontWeight: '700' },
  meta: { color: colors.subtitle, fontSize: 12, marginTop: 1 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  modalWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#0e0a1f', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingBottom: 30, maxHeight: '88%', borderWidth: 1, borderColor: colors.border },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)', alignSelf: 'center', marginBottom: 16 },
  sheetName: { color: '#fff', fontSize: 20, fontWeight: '900' },
  sheetMeta: { color: colors.subtitle, fontSize: 13, marginTop: 3, textTransform: 'capitalize' },
  countRow: { flexDirection: 'row', gap: 12, marginTop: 16 },
  count: { flex: 1, backgroundColor: colors.card, borderRadius: 14, padding: 12, alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  countN: { color: '#fff', fontSize: 20, fontWeight: '900' },
  countL: { color: colors.subtitle, fontSize: 11, marginTop: 2 },
  section: { color: '#fff', fontSize: 14, fontWeight: '800', marginTop: 20, marginBottom: 10 },
  sectionNote: { color: colors.subtitle, fontSize: 11, fontWeight: '500' },
  actGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  actBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, backgroundColor: 'rgba(255,255,255,0.03)' },
  actTxt: { fontWeight: '700', fontSize: 13 },
  lockNote: { color: colors.muted, fontSize: 11, marginTop: 14, fontStyle: 'italic' },
  closeBtn: { alignItems: 'center', paddingVertical: 14, marginTop: 6 },
  closeTxt: { color: colors.subtitle, fontSize: 14, fontWeight: '700' },
  input: { backgroundColor: colors.card, borderRadius: 12, paddingHorizontal: 14, height: 48, color: '#fff', borderWidth: 1, borderColor: colors.border, marginTop: 12 },
  createBtn: { borderRadius: 50, overflow: 'hidden', marginTop: 18 },
  createGrad: { alignItems: 'center', paddingVertical: 15 },
  createTxt: { color: '#fff', fontSize: 15, fontWeight: '800' },
});
