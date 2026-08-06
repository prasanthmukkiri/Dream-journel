import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TextInput, TouchableOpacity, ActivityIndicator,
  Modal, ScrollView, Alert, KeyboardAvoidingView, Platform, RefreshControl,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import {
  adminGetUsers, adminGetUser, adminBanUser, adminUnbanUser,
  adminSetAiLimit, adminDeleteUser, adminCreateUser, adminUpdateUserCredentials,
  adminGetUserWallet, adminAdjustUserCoins, adminGetWallets,
} from '../../services/api';
import { colors } from '../../utils/theme';
import AdminModeration from './AdminModeration';
import AdminStaff from './AdminStaff';
import ServicesHealth from './ServicesHealth';
import PushCampaigns from './PushCampaigns';
import ErrorRetry from '../../components/ErrorRetry';

const STATUS_TINT = { active: '#34d399', temp_banned: '#fbbf24', perm_banned: '#f87171' };

export default function AdminManagement({ role }) {
  const canStaff = role === 'superadmin' || role === 'admin';
  const [seg, setSeg] = useState('users'); // users | reports | staff
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [detail, setDetail] = useState(null);     // selected user detail
  const [creating, setCreating] = useState(false); // create-user modal

  // Load page 1 (fresh) for a given query
  const load = useCallback(async (q = '') => {
    setLoading(true); setLoadError(false);
    try {
      const { data } = await adminGetUsers(q, 1);
      setUsers(data.users || []);
      setPage(1);
      setHasMore(!!data.hasMore);
    } catch (_) { setLoadError(true); } finally { setLoading(false); }
  }, []);

  // Append the next page (infinite scroll)
  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore || loading) return;
    setLoadingMore(true);
    try {
      const next = page + 1;
      const { data } = await adminGetUsers(search, next);
      setUsers((prev) => [...prev, ...(data.users || [])]);
      setPage(next);
      setHasMore(!!data.hasMore);
    } catch (_) {} finally { setLoadingMore(false); }
  }, [loadingMore, hasMore, loading, page, search]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setTimeout(() => load(search), 350); return () => clearTimeout(t); }, [search]);

  const openDetail = async (u) => {
    setDetail({ loading: true, user: u });
    try { const { data } = await adminGetUser(u.id); setDetail({ ...data }); }
    catch (_) { setDetail({ user: u, counts: {}, recentDreams: [] }); }
  };

  const refreshAfter = () => { load(search); };

  return (
    <View style={s.root}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.segScroll} contentContainerStyle={s.segRow}>
        {[['users', 'Users'], ['reports', 'Reports'], ...(canStaff ? [['staff', 'Staff']] : []), ...(role === 'superadmin' ? [['wallets', 'Coins'], ['services', 'Services'], ['campaigns', 'Campaigns']] : [])].map(([k, label]) => (
          <TouchableOpacity key={k} style={[s.seg, seg === k && s.segActive]} onPress={() => setSeg(k)} activeOpacity={0.8}>
            <Text style={[s.segTxt, seg === k && s.segTxtActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {seg === 'staff' ? <AdminStaff /> : seg === 'reports' ? <AdminModeration /> : seg === 'services' ? <ServicesHealth /> : seg === 'campaigns' ? <PushCampaigns /> : seg === 'wallets' ? <WalletsList onOpen={openDetail} /> : (
      <>
      <View style={s.searchRow}>
        <View style={s.searchBox}>
          <Ionicons name="search" size={16} color={colors.subtitle} />
          <TextInput
            style={s.searchInput} placeholder="Search users…" placeholderTextColor={colors.muted}
            value={search} onChangeText={setSearch} autoCapitalize="none"
          />
        </View>
        <TouchableOpacity style={s.addBtn} onPress={() => setCreating(true)} activeOpacity={0.85}>
          <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.addGrad}>
            <Ionicons name="person-add" size={18} color="#fff" />
          </LinearGradient>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={s.center}><ActivityIndicator color="#a855f7" /></View>
      ) : (
        <FlatList
          data={users}
          keyExtractor={(u) => u.id}
          contentContainerStyle={{ padding: 16, paddingTop: 4 }}
          ListEmptyComponent={loadError ? <ErrorRetry onRetry={() => load(search)} /> : <Text style={s.dim}>No users found.</Text>}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(search); setRefreshing(false); }} tintColor="#a855f7" />}
          ListFooterComponent={loadingMore ? <ActivityIndicator color="#a855f7" style={{ marginVertical: 16 }} /> : null}
          renderItem={({ item }) => (
            <TouchableOpacity style={s.userRow} onPress={() => openDetail(item)} activeOpacity={0.75}>
              <View style={s.avatar}><Text style={s.avatarTxt}>{(item.username || '?')[0].toUpperCase()}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={s.userName} numberOfLines={1}>@{item.username}</Text>
                <Text style={s.userMeta} numberOfLines={1}>{item.email || 'no email'} · {item.dream_count} dreams</Text>
              </View>
              <View style={[s.statusDot, { backgroundColor: STATUS_TINT[item.account_status] || '#6b6b8a' }]} />
            </TouchableOpacity>
          )}
        />
      )}

      <UserDetailModal detail={detail} role={role} onClose={() => setDetail(null)} onChanged={refreshAfter} />
      <CreateUserModal visible={creating} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); load(); }} />
      </>
      )}
    </View>
  );
}

// ── User detail / actions ───────────────────────────────────────────────────
function UserDetailModal({ detail, role, onClose, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState('');
  const [cu, setCu] = useState('');   // edit username
  const [ce, setCe] = useState('');   // edit email
  const [cp, setCp] = useState('');   // new password
  const [wallet, setWallet] = useState(null);   // { balance, reconciled, transactions }
  const [coinAmt, setCoinAmt] = useState('');
  const [coinReason, setCoinReason] = useState('');
  const isSuper = role === 'superadmin';
  useEffect(() => {
    setLimit(detail?.user?.ai_daily_limit != null ? String(detail.user.ai_daily_limit) : '');
    setCu(detail?.user?.username || ''); setCe(detail?.user?.email || ''); setCp('');
    setWallet(null); setCoinAmt(''); setCoinReason('');
    if (isSuper && detail?.user?.id) {
      adminGetUserWallet(detail.user.id).then((r) => setWallet(r.data)).catch(() => setWallet({ balance: 0, transactions: [] }));
    }
  }, [detail?.user?.id]);
  if (!detail) return null;
  const u = detail.user || {};

  const adjustCoins = async (sign) => {
    const n = parseInt(coinAmt, 10);
    if (!Number.isInteger(n) || n <= 0) { Alert.alert('Enter amount', 'Enter a positive whole number of coins.'); return; }
    const signed = sign * n;
    setBusy(true);
    try {
      await adminAdjustUserCoins(u.id, signed, coinReason);
      const { data } = await adminGetUserWallet(u.id);
      setWallet(data); setCoinAmt(''); setCoinReason('');
      Alert.alert('Done', `${signed > 0 ? 'Added' : 'Removed'} ${n} coins. New balance: ${data.balance}.`);
    } catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed'); }
    finally { setBusy(false); }
  };

  const act = async (fn, confirmMsg) => {
    const run = async () => { setBusy(true); try { await fn(); onChanged(); onClose(); } catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed'); } finally { setBusy(false); } };
    if (confirmMsg) Alert.alert('Confirm', confirmMsg, [{ text: 'Cancel', style: 'cancel' }, { text: 'Yes', style: 'destructive', onPress: run }]);
    else run();
  };

  const saveCreds = async () => {
    const payload = {};
    if (cu && cu !== u.username) payload.username = cu;
    if (ce && ce !== u.email) payload.email = ce;
    if (cp) payload.password = cp;
    if (!Object.keys(payload).length) { Alert.alert('No changes', 'Edit username, email, or password first.'); return; }
    setBusy(true);
    try { await adminUpdateUserCredentials(u.id, payload); Alert.alert('Saved', 'Credentials updated.'); onChanged(); onClose(); }
    catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed'); }
    finally { setBusy(false); }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.modalWrap}>
        <View style={s.sheet}>
          <View style={s.sheetHandle} />
          {detail.loading ? <ActivityIndicator color="#a855f7" style={{ marginVertical: 30 }} /> : (
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={s.sheetName}>@{u.username}</Text>
              <Text style={s.sheetEmail}>{u.email} · {u.account_status?.replace('_', ' ')}</Text>
              {u.ban_reason ? <Text style={s.banReason}>Ban reason: {u.ban_reason}</Text> : null}

              <View style={s.countRow}>
                <Count n={detail.counts?.dreams ?? u.dream_count ?? 0} label="Dreams" />
                <Count n={detail.counts?.followers ?? 0} label="Followers" />
                <Count n={detail.counts?.reports_against ?? 0} label="Reports" />
              </View>

              {/* Wallet — super-admin only */}
              {isSuper && (
                <>
                  <Text style={s.section}>Wallet (coins)</Text>
                  <View style={s.walletCard}>
                    <MaterialCommunityIcons name="circle-multiple-outline" size={22} color="#fbbf24" />
                    <Text style={s.walletBal}>{wallet ? wallet.balance.toLocaleString() : '…'} <Text style={s.walletUnit}>coins</Text></Text>
                    {wallet && wallet.reconciled === false ? <Text style={s.walletWarn}>⚠ ledger mismatch</Text> : null}
                  </View>
                  <View style={s.limitRow}>
                    <TextInput style={s.limitInput} keyboardType="number-pad" placeholder="amount" placeholderTextColor={colors.muted} value={coinAmt} onChangeText={(v) => setCoinAmt(v.replace(/[^0-9]/g, ''))} />
                    <TouchableOpacity style={[s.coinBtn, { backgroundColor: 'rgba(34,197,94,0.22)', borderColor: 'rgba(34,197,94,0.5)' }]} disabled={busy} onPress={() => adjustCoins(1)} activeOpacity={0.85}><Text style={[s.smallBtnTxt, { color: '#4ade80' }]}>+ Add</Text></TouchableOpacity>
                    <TouchableOpacity style={[s.coinBtn, { backgroundColor: 'rgba(248,113,113,0.2)', borderColor: 'rgba(248,113,113,0.5)' }]} disabled={busy} onPress={() => adjustCoins(-1)} activeOpacity={0.85}><Text style={[s.smallBtnTxt, { color: '#fca5a5' }]}>− Remove</Text></TouchableOpacity>
                  </View>
                  <TextInput style={s.credInput} placeholder="reason (optional, logged)" placeholderTextColor={colors.muted} value={coinReason} onChangeText={setCoinReason} />
                  {wallet?.transactions?.length ? (
                    <View style={s.txWrap}>
                      {wallet.transactions.slice(0, 6).map((t) => (
                        <View key={t.id} style={s.txRow}>
                          <Text style={s.txType}>{t.type.replace(/_/g, ' ')}</Text>
                          <Text style={[s.txAmt, { color: t.amount > 0 ? '#4ade80' : '#fca5a5' }]}>{t.amount > 0 ? '+' : ''}{t.amount}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </>
              )}

              {/* Credentials (admin only) */}
              <Text style={s.section}>Credentials</Text>
              <TextInput style={s.credInput} value={cu} onChangeText={(v) => setCu(v.toLowerCase().replace(/[^a-z0-9_]/g, ''))} autoCapitalize="none" placeholder="username" placeholderTextColor={colors.muted} />
              <TextInput style={s.credInput} value={ce} onChangeText={setCe} autoCapitalize="none" keyboardType="email-address" placeholder="email" placeholderTextColor={colors.muted} />
              <TextInput style={s.credInput} value={cp} onChangeText={setCp} secureTextEntry placeholder="new password (leave blank to keep)" placeholderTextColor={colors.muted} />
              <TouchableOpacity style={s.credBtn} disabled={busy} onPress={saveCreds} activeOpacity={0.85}>
                <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.credGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                  <Text style={s.credBtnTxt}>Save credentials</Text>
                </LinearGradient>
              </TouchableOpacity>

              {/* AI limit */}
              <Text style={s.section}>AI daily limit</Text>
              <View style={s.limitRow}>
                <TextInput
                  style={s.limitInput} keyboardType="number-pad" placeholder="default"
                  placeholderTextColor={colors.muted} value={limit} onChangeText={setLimit}
                />
                <TouchableOpacity style={s.smallBtn} disabled={busy}
                  onPress={() => act(() => adminSetAiLimit(u.id, limit === '' ? null : Number(limit)))}>
                  <Text style={s.smallBtnTxt}>Set</Text>
                </TouchableOpacity>
              </View>

              {/* Ban actions */}
              <Text style={s.section}>Moderation</Text>
              <View style={s.actGrid}>
                {u.account_status === 'active' ? (
                  <>
                    <ActBtn icon="time" color="#fbbf24" label="Temp ban 7d" disabled={busy}
                      onPress={() => act(() => adminBanUser(u.id, 'temp', 7, 'Policy violation'))} />
                    <ActBtn icon="ban" color="#f87171" label="Permanent ban" disabled={busy}
                      onPress={() => act(() => adminBanUser(u.id, 'perm', 0, 'Severe violation'), 'Permanently ban this user?')} />
                  </>
                ) : (
                  <ActBtn icon="checkmark-circle" color="#34d399" label="Unban" disabled={busy}
                    onPress={() => act(() => adminUnbanUser(u.id))} />
                )}
                <ActBtn icon="trash" color="#f87171" label="Delete user" disabled={busy}
                  onPress={() => act(() => adminDeleteUser(u.id), 'Delete this user and all their data? This cannot be undone.')} />
              </View>
            </ScrollView>
          )}
          <TouchableOpacity style={s.closeBtn} onPress={onClose}><Text style={s.closeTxt}>Close</Text></TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

// ── Create user ───────────────────────────────────────────────────────────
function CreateUserModal({ visible, onClose, onCreated }) {
  const [f, setF] = useState({ username: '', email: '', password: '', fullName: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((p) => ({ ...p, [k]: k === 'username' ? v.toLowerCase().replace(/[^a-z0-9_]/g, '') : v }));

  const submit = async () => {
    setBusy(true);
    try { await adminCreateUser({ ...f, username: f.username.toLowerCase() }); setF({ username: '', email: '', password: '', fullName: '' }); onCreated(); }
    catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed to create'); }
    finally { setBusy(false); }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.modalWrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.sheet}>
          <View style={s.sheetHandle} />
          <Text style={s.sheetName}>Create user</Text>
          {['fullName', 'username', 'email', 'password'].map((k) => (
            <TextInput key={k} style={s.createInput} placeholder={k === 'fullName' ? 'Full name' : k}
              placeholderTextColor={colors.muted} value={f[k]} onChangeText={set(k)}
              autoCapitalize={k === 'fullName' ? 'words' : 'none'} secureTextEntry={k === 'password'} />
          ))}
          <TouchableOpacity style={s.createBtn} onPress={submit} disabled={busy} activeOpacity={0.85}>
            <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.createGrad}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.createBtnTxt}>Create account</Text>}
            </LinearGradient>
          </TouchableOpacity>
          <TouchableOpacity style={s.closeBtn} onPress={onClose}><Text style={s.closeTxt}>Cancel</Text></TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ── Coins overview: every user ranked by balance ────────────────────────────
function WalletsList({ onOpen }) {
  const [rows, setRows] = useState([]);
  const [totals, setTotals] = useState({ totalCoins: 0, holders: 0 });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [more, setMore] = useState(false);

  const load = useCallback(async (q = '') => {
    setLoading(true);
    try {
      const { data } = await adminGetWallets(q, 1);
      setRows(data.wallets || []); setPage(1); setHasMore(!!data.hasMore);
      setTotals({ totalCoins: data.totalCoins || 0, holders: data.holders || 0 });
    } catch (_) {} finally { setLoading(false); }
  }, []);
  useEffect(() => { const t = setTimeout(() => load(search), 350); return () => clearTimeout(t); }, [search]);

  const loadMore = useCallback(async () => {
    if (more || !hasMore || loading) return;
    setMore(true);
    try { const next = page + 1; const { data } = await adminGetWallets(search, next); setRows((p) => [...p, ...(data.wallets || [])]); setPage(next); setHasMore(!!data.hasMore); }
    catch (_) {} finally { setMore(false); }
  }, [more, hasMore, loading, page, search]);

  return (
    <View style={{ flex: 1 }}>
      <View style={s.totalsCard}>
        <View style={s.totalItem}><Text style={s.totalN}>{totals.totalCoins.toLocaleString()}</Text><Text style={s.totalL}>COINS IN CIRCULATION</Text></View>
        <View style={s.totalDiv} />
        <View style={s.totalItem}><Text style={s.totalN}>{totals.holders.toLocaleString()}</Text><Text style={s.totalL}>HOLDERS</Text></View>
      </View>
      <View style={[s.searchRow, { paddingTop: 0 }]}>
        <View style={s.searchBox}>
          <Ionicons name="search" size={16} color={colors.subtitle} />
          <TextInput style={s.searchInput} placeholder="Search users…" placeholderTextColor={colors.muted} value={search} onChangeText={setSearch} autoCapitalize="none" />
        </View>
      </View>
      {loading ? (
        <View style={s.center}><ActivityIndicator color="#a855f7" /></View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(u) => u.id}
          contentContainerStyle={{ padding: 16, paddingTop: 4 }}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={<Text style={s.dim}>No users.</Text>}
          ListFooterComponent={more ? <ActivityIndicator color="#a855f7" style={{ marginVertical: 16 }} /> : null}
          renderItem={({ item, index }) => (
            <TouchableOpacity style={s.userRow} onPress={() => onOpen(item)} activeOpacity={0.75}>
              <Text style={s.rank}>{index + 1}</Text>
              <View style={s.avatar}><Text style={s.avatarTxt}>{(item.username || '?')[0].toUpperCase()}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={s.userName} numberOfLines={1}>@{item.username}</Text>
                <Text style={s.userMeta} numberOfLines={1}>{item.email || 'no email'}</Text>
              </View>
              <View style={s.coinPill}><MaterialCommunityIcons name="circle-multiple-outline" size={13} color="#fbbf24" /><Text style={s.coinPillTxt}>{item.balance.toLocaleString()}</Text></View>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

const Count = ({ n, label }) => (
  <View style={s.count}><Text style={s.countN}>{n}</Text><Text style={s.countL}>{label}</Text></View>
);
const ActBtn = ({ icon, color, label, onPress, disabled }) => (
  <TouchableOpacity style={[s.actBtn, { borderColor: `${color}55` }]} onPress={onPress} disabled={disabled} activeOpacity={0.8}>
    <Ionicons name={icon} size={18} color={color} />
    <Text style={[s.actTxt, { color }]}>{label}</Text>
  </TouchableOpacity>
);

const s = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  dim: { color: colors.subtitle, fontSize: 13, textAlign: 'center', marginTop: 30 },
  segScroll: { flexGrow: 0, flexShrink: 0 },
  segRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  seg: { paddingVertical: 9, paddingHorizontal: 18, borderRadius: 12, alignItems: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  segActive: { backgroundColor: 'rgba(139,92,246,0.25)', borderColor: colors.borderBright },
  segTxt: { color: colors.subtitle, fontWeight: '700', fontSize: 13 },
  segTxtActive: { color: '#fff' },
  searchRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 10 },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.card, borderRadius: 14, paddingHorizontal: 12, height: 44, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, color: '#fff', fontSize: 14 },
  addBtn: { borderRadius: 14, overflow: 'hidden' },
  addGrad: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(139,92,246,0.25)', alignItems: 'center', justifyContent: 'center' },
  avatarTxt: { color: '#c4b5fd', fontWeight: '900', fontSize: 16 },
  userName: { color: '#fff', fontSize: 14, fontWeight: '700' },
  userMeta: { color: colors.subtitle, fontSize: 12, marginTop: 1 },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  totalsCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 4, marginBottom: 10, backgroundColor: 'rgba(245,158,11,0.1)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.3)', borderRadius: 16, paddingVertical: 14 },
  totalItem: { flex: 1, alignItems: 'center' },
  totalN: { color: '#fde68a', fontSize: 20, fontWeight: '900' },
  totalL: { color: '#d6b97a', fontSize: 9.5, fontWeight: '800', letterSpacing: 0.8, marginTop: 3 },
  totalDiv: { width: 1, height: 32, backgroundColor: 'rgba(251,191,36,0.25)' },
  rank: { color: colors.muted, fontSize: 12, fontWeight: '800', width: 20, textAlign: 'center' },
  coinPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(245,158,11,0.18)', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1, borderColor: 'rgba(251,191,36,0.4)' },
  coinPillTxt: { color: '#fde68a', fontSize: 13, fontWeight: '900' },
  // modal
  modalWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#0e0a1f', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingBottom: 30, maxHeight: '88%', borderWidth: 1, borderColor: colors.border },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)', alignSelf: 'center', marginBottom: 16 },
  sheetName: { color: '#fff', fontSize: 20, fontWeight: '900' },
  sheetEmail: { color: colors.subtitle, fontSize: 13, marginTop: 3, textTransform: 'capitalize' },
  banReason: { color: '#fbbf24', fontSize: 12, marginTop: 6 },
  countRow: { flexDirection: 'row', gap: 12, marginTop: 16 },
  count: { flex: 1, backgroundColor: colors.card, borderRadius: 14, padding: 12, alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  countN: { color: '#fff', fontSize: 20, fontWeight: '900' },
  countL: { color: colors.subtitle, fontSize: 11, marginTop: 2 },
  section: { color: '#fff', fontSize: 14, fontWeight: '800', marginTop: 20, marginBottom: 10 },
  credInput: { backgroundColor: colors.card, borderRadius: 12, paddingHorizontal: 14, height: 46, color: '#fff', borderWidth: 1, borderColor: colors.border, marginBottom: 10 },
  credBtn: { borderRadius: 50, overflow: 'hidden', marginTop: 2 },
  credGrad: { alignItems: 'center', paddingVertical: 13 },
  credBtnTxt: { color: '#fff', fontSize: 14, fontWeight: '800' },
  limitRow: { flexDirection: 'row', gap: 10 },
  limitInput: { flex: 1, backgroundColor: colors.card, borderRadius: 12, paddingHorizontal: 14, height: 46, color: '#fff', borderWidth: 1, borderColor: colors.border },
  smallBtn: { paddingHorizontal: 22, borderRadius: 12, backgroundColor: 'rgba(139,92,246,0.3)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  smallBtnTxt: { color: '#fff', fontWeight: '800' },
  coinBtn: { paddingHorizontal: 14, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  walletCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(245,158,11,0.1)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.35)', borderRadius: 14, padding: 14, marginBottom: 10 },
  walletBal: { color: '#fde68a', fontSize: 22, fontWeight: '900' },
  walletUnit: { color: '#fde68a', fontSize: 13, fontWeight: '700' },
  walletWarn: { color: '#fbbf24', fontSize: 11, fontWeight: '800', marginLeft: 'auto' },
  txWrap: { marginTop: 10, backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  txRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  txType: { color: colors.subtitle, fontSize: 12.5, textTransform: 'capitalize' },
  txAmt: { fontSize: 13.5, fontWeight: '900' },
  actGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  actBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, backgroundColor: 'rgba(255,255,255,0.03)' },
  actTxt: { fontWeight: '700', fontSize: 13 },
  closeBtn: { alignItems: 'center', paddingVertical: 14, marginTop: 6 },
  closeTxt: { color: colors.subtitle, fontSize: 14, fontWeight: '700' },
  createInput: { backgroundColor: colors.card, borderRadius: 12, paddingHorizontal: 14, height: 48, color: '#fff', borderWidth: 1, borderColor: colors.border, marginTop: 12 },
  createBtn: { borderRadius: 50, overflow: 'hidden', marginTop: 18 },
  createGrad: { alignItems: 'center', paddingVertical: 15 },
  createBtnTxt: { color: '#fff', fontSize: 15, fontWeight: '800' },
});
