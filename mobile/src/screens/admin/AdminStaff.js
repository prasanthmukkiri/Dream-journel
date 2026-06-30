import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator,
  Modal, TextInput, Alert, KeyboardAvoidingView, Platform, Switch, RefreshControl,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { adminGetStaff, adminCreateStaff, adminUpdateStaff, adminDeleteStaff } from '../../services/api';
import { colors } from '../../utils/theme';
import ErrorRetry from '../../components/ErrorRetry';

const ROLES = ['manager', 'admin'];
const ROLE_TINT = { superadmin: '#fbbf24', admin: '#a855f7', support: '#22d3ee', manager: '#34d399' };

export default function AdminStaff() {
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [loadErr, setLoadErr] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    setLoading(true); setLoadErr(false);
    try { const { data } = await adminGetStaff(); setStaff(data.staff || []); }
    catch (e) { if (e.response?.status === 403) setDenied(true); else setLoadErr(true); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const toggleActive = async (m) => {
    try { await adminUpdateStaff(m.id, { is_active: !m.is_active }); load(); }
    catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed'); }
  };
  const remove = (m) => Alert.alert('Remove staff', `Delete @${m.username}? (superadmin only)`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => { try { await adminDeleteStaff(m.id); load(); } catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed'); } } },
  ]);

  if (loading) return <View style={s.center}><ActivityIndicator color="#a855f7" /></View>;
  if (denied) return <View style={s.center}><Ionicons name="lock-closed" size={36} color={colors.muted} /><Text style={s.dim}>Only admins can manage staff.</Text></View>;

  return (
    <View style={{ flex: 1 }}>
      <View style={s.topRow}>
        <Text style={s.hint}>Owner + Management team</Text>
        <TouchableOpacity style={s.addBtn} onPress={() => setCreating(true)} activeOpacity={0.85}>
          <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.addGrad}><Ionicons name="person-add" size={16} color="#fff" /><Text style={s.addTxt}>New</Text></LinearGradient>
        </TouchableOpacity>
      </View>
      <FlatList
        data={staff}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: 16, paddingTop: 4, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor="#a855f7" />}
        ListEmptyComponent={loadErr ? <ErrorRetry onRetry={load} message="Couldn't load staff — check your connection." /> : null}
        renderItem={({ item }) => (
          <View style={s.row}>
            <View style={[s.avatar, { backgroundColor: (ROLE_TINT[item.role] || '#666') + '33' }]}>
              <Text style={[s.avatarTxt, { color: ROLE_TINT[item.role] || '#fff' }]}>{(item.username || '?')[0].toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.name}>@{item.username}</Text>
              <Text style={s.meta}><Text style={{ color: ROLE_TINT[item.role] }}>{item.role}</Text>{item.is_active ? '' : ' · disabled'}</Text>
            </View>
            {item.role !== 'superadmin' && (
              <>
                <TouchableOpacity onPress={() => setEditing(item)} style={{ marginRight: 6 }}><Ionicons name="create-outline" size={19} color={colors.accent} /></TouchableOpacity>
                <Switch value={item.is_active} onValueChange={() => toggleActive(item)} trackColor={{ true: '#7c3aed', false: '#3a3450' }} thumbColor="#fff" />
                <TouchableOpacity onPress={() => remove(item)} style={{ marginLeft: 8 }}><Ionicons name="trash-outline" size={18} color="#f87171" /></TouchableOpacity>
              </>
            )}
          </View>
        )}
      />
      <CreateStaffModal visible={creating} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); load(); }} />
      <EditStaffModal member={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
    </View>
  );
}

function CreateStaffModal({ visible, onClose, onCreated }) {
  const [f, setF] = useState({ username: '', email: '', password: '', fullName: '', role: 'manager' });
  const [busy, setBusy] = useState(false);
  // Usernames are auto-cleaned to lowercase letters/numbers/underscores (no spaces).
  const set = (k) => (v) => setF((p) => ({ ...p, [k]: k === 'username' ? v.toLowerCase().replace(/[^a-z0-9_]/g, '') : v }));

  const submit = async () => {
    setBusy(true);
    try { await adminCreateStaff({ ...f, username: f.username.toLowerCase() }); setF({ username: '', email: '', password: '', fullName: '', role: 'manager' }); onCreated(); }
    catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed to create'); }
    finally { setBusy(false); }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.modalWrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.sheet}>
          <View style={s.handle} />
          <Text style={s.sheetTitle}>New management member</Text>
          <Text style={s.roleLabel}>Joins the Management team — can generate users & issue temporary bans. (Admins are not created here — there is one owner.)</Text>
          {['fullName', 'username', 'email', 'password'].map((k) => (
            <View key={k}>
              <TextInput style={s.input} placeholder={k === 'fullName' ? 'Full name' : k} placeholderTextColor={colors.muted}
                value={f[k]} onChangeText={set(k)} autoCapitalize={k === 'fullName' ? 'words' : 'none'}
                keyboardType={k === 'email' ? 'email-address' : 'default'} secureTextEntry={k === 'password'} />
              {k === 'username' ? <Text style={s.fieldHint}>lowercase letters, numbers, underscores — no spaces</Text> : null}
            </View>
          ))}
          <TouchableOpacity style={s.createBtn} onPress={submit} disabled={busy} activeOpacity={0.85}>
            <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.createGrad}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={s.createTxt}>Create member</Text>}</LinearGradient>
          </TouchableOpacity>
          <TouchableOpacity style={s.closeBtn} onPress={onClose}><Text style={s.closeTxt}>Cancel</Text></TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function EditStaffModal({ member, onClose, onSaved }) {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (member) { setUsername(member.username || ''); setEmail(member.email || ''); setPassword(''); } }, [member?.id]);
  if (!member) return null;

  const save = async () => {
    const payload = {};
    if (username && username !== member.username) payload.username = username;
    if (email && email !== member.email) payload.email = email;
    if (password) payload.password = password;
    if (!Object.keys(payload).length) { Alert.alert('No changes', 'Edit a field first.'); return; }
    setBusy(true);
    try { await adminUpdateStaff(member.id, payload); onSaved(); }
    catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed'); }
    finally { setBusy(false); }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.modalWrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.sheet}>
          <View style={s.handle} />
          <Text style={s.sheetTitle}>Edit @{member.username}</Text>
          <TextInput style={s.input} value={username} onChangeText={(v) => setUsername(v.toLowerCase().replace(/[^a-z0-9_]/g, ''))} autoCapitalize="none" placeholder="username" placeholderTextColor={colors.muted} />
          <Text style={s.fieldHint}>lowercase letters, numbers, underscores — no spaces</Text>
          <TextInput style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="email" placeholderTextColor={colors.muted} />
          <TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry placeholder="new password (leave blank to keep)" placeholderTextColor={colors.muted} />
          <TouchableOpacity style={s.createBtn} onPress={save} disabled={busy} activeOpacity={0.85}>
            <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.createGrad}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={s.createTxt}>Save changes</Text>}</LinearGradient>
          </TouchableOpacity>
          <TouchableOpacity style={s.closeBtn} onPress={onClose}><Text style={s.closeTxt}>Cancel</Text></TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  dim: { color: colors.subtitle, fontSize: 13 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  hint: { color: colors.subtitle, fontSize: 12, fontWeight: '600' },
  addBtn: { borderRadius: 12, overflow: 'hidden' },
  addGrad: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9 },
  addTxt: { color: '#fff', fontWeight: '800', fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarTxt: { fontWeight: '900', fontSize: 16 },
  name: { color: '#fff', fontSize: 14, fontWeight: '700' },
  meta: { color: colors.subtitle, fontSize: 12, marginTop: 1, textTransform: 'capitalize' },
  modalWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#0e0a1f', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 30, borderWidth: 1, borderColor: colors.border },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)', alignSelf: 'center', marginBottom: 14 },
  sheetTitle: { color: '#fff', fontSize: 20, fontWeight: '900', marginBottom: 12 },
  roleLabel: { color: colors.subtitle, fontSize: 11, fontWeight: '700', letterSpacing: 0.6, marginBottom: 8 },
  roleRow: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  rolePill: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  rolePillTxt: { color: colors.subtitle, fontWeight: '700', fontSize: 12, textTransform: 'capitalize' },
  input: { backgroundColor: colors.card, borderRadius: 12, paddingHorizontal: 14, height: 48, color: '#fff', borderWidth: 1, borderColor: colors.border, marginTop: 12 },
  fieldHint: { color: colors.muted, fontSize: 11, marginTop: 5, marginLeft: 4 },
  createBtn: { borderRadius: 50, overflow: 'hidden', marginTop: 18 },
  createGrad: { alignItems: 'center', paddingVertical: 15 },
  createTxt: { color: '#fff', fontSize: 15, fontWeight: '800' },
  closeBtn: { alignItems: 'center', paddingVertical: 14 },
  closeTxt: { color: colors.subtitle, fontWeight: '700' },
});
