import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Switch, TouchableOpacity, RefreshControl, TextInput, Alert, Modal, FlatList } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons , FontAwesome5 } from '@expo/vector-icons';
import { adminDashboard, adminRevenue, adminUpdateSettings, adminGetBugs, adminUpdateBug, adminBroadcast, adminGetBroadcasts, adminGetAudit, adminGetStaffReports, adminUpdateStaffReport } from '../../services/api';
import { colors } from '../../utils/theme';
import ErrorRetry from '../../components/ErrorRetry';

const money = (c) => '₹' + Math.round((c || 0) / 100).toLocaleString('en-IN');

const StatCard = ({ icon, label, value, tint }) => (
  <View style={s.stat}>
    <LinearGradient colors={[`${tint}33`, 'transparent']} style={StyleSheet.absoluteFill} />
    <Ionicons name={icon} size={18} color={tint} />
    <Text style={s.statVal}>{value}</Text>
    <Text style={s.statLabel}>{label}</Text>
  </View>
);

export default function AdminDashboard({ role }) {
  const isSuper = role === 'superadmin';
  const [data, setData] = useState(null);
  const [rev, setRev] = useState(null);
  const [bugs, setBugs] = useState([]);
  const [audit, setAudit] = useState([]);
  const [teamReports, setTeamReports] = useState([]);
  const [broadcasts, setBroadcasts] = useState([]);
  const [bTitle, setBTitle] = useState('');
  const [bMsg, setBMsg] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dashError, setDashError] = useState(false);
  // config fields
  const [cfgMsg, setCfgMsg] = useState('');
  const [cfgLimit, setCfgLimit] = useState('');
  const [savingCfg, setSavingCfg] = useState(false);
  // audit search modal
  const [auditModal, setAuditModal] = useState(false);
  const [aSearch, setASearch] = useState('');
  const [aEntries, setAEntries] = useState([]);
  const [aPage, setAPage] = useState(1);
  const [aHasMore, setAHasMore] = useState(false);
  const [aLoading, setALoading] = useState(false);

  const load = useCallback(async () => {
    setDashError(false);
    try {
      const [d, b, bc, au, tr, rv] = await Promise.all([
        adminDashboard(), adminGetBugs(), adminGetBroadcasts(), adminGetAudit(),
        adminGetStaffReports().catch(() => ({ data: { reports: [] } })),
        adminRevenue().catch(() => ({ data: null })),
      ]);
      setData(d.data);
      setRev(rv.data);
      setBugs(b.data.bugs || []);
      setBroadcasts(bc.data.broadcasts || []);
      setAudit(au.data.entries || []);
      setTeamReports(tr.data.reports || []);
      setCfgMsg(d.data.settings?.maintenance_message || '');
      setCfgLimit(d.data.settings?.default_ai_daily_limit != null ? String(d.data.settings.default_ai_daily_limit) : '');
    } catch (_) { setDashError(true); } finally { setLoading(false); setRefreshing(false); }
  }, []);

  const saveConfig = async () => {
    setSavingCfg(true);
    try {
      await adminUpdateSettings({ maintenance_message: cfgMsg, default_ai_daily_limit: Math.max(0, parseInt(cfgLimit) || 0) });
      Alert.alert('Saved', 'Configuration updated.');
    } catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed'); }
    finally { setSavingCfg(false); }
  };

  const loadAudit = async (search, page) => {
    setALoading(true);
    try {
      const { data } = await adminGetAudit(search, page);
      setAEntries((prev) => (page === 1 ? data.entries : [...prev, ...data.entries]));
      setAPage(page); setAHasMore(!!data.hasMore);
    } catch (_) {} finally { setALoading(false); }
  };
  const openAudit = () => { setAuditModal(true); setASearch(''); loadAudit('', 1); };

  const sendBroadcast = async () => {
    if (!bMsg.trim()) return;
    setSending(true);
    try {
      const { data } = await adminBroadcast(bTitle.trim() || null, bMsg.trim());
      setBroadcasts((b) => [data.broadcast, ...b]);
      setBTitle(''); setBMsg('');
      Alert.alert('Sent', `Announcement delivered to ${data.broadcast.recipients} users.`);
    } catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed to send'); }
    finally { setSending(false); }
  };

  useEffect(() => { load(); }, [load]);

  const setSetting = async (key, value) => {
    setData((d) => ({ ...d, settings: { ...d.settings, [key]: value } })); // optimistic
    try { await adminUpdateSettings({ [key]: value }); } catch (_) { load(); }
  };

  const cycleBug = async (bug) => {
    const next = bug.status === 'open' ? 'in_progress' : bug.status === 'in_progress' ? 'resolved' : 'open';
    setBugs((bs) => bs.map((x) => (x.id === bug.id ? { ...x, status: next } : x)));
    try { await adminUpdateBug(bug.id, next); } catch (_) { load(); }
  };

  const cycleTeamReport = async (rep) => {
    const next = rep.status === 'open' ? 'in_progress' : rep.status === 'in_progress' ? 'resolved' : 'open';
    setTeamReports((rs) => rs.map((x) => (x.id === rep.id ? { ...x, status: next } : x)));
    try { await adminUpdateStaffReport(rep.id, next); } catch (_) { load(); }
  };

  if (loading) return <View style={s.center}><ActivityIndicator color="#a855f7" /></View>;
  if (!data) return <ErrorRetry onRetry={() => { setLoading(true); load(); }} message={dashError ? "Couldn't load the dashboard — check your connection." : 'No data.'} />;

  const t = data.totals || {};
  const maint = data.settings?.maintenance_mode;
  const appOn = data.settings?.app_enabled !== false;

  return (
    <ScrollView contentContainerStyle={s.scroll} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor="#a855f7" />}>
      <View style={s.grid}>
        <StatCard icon="people"        label="Total users"  value={t.total_users ?? '—'}   tint="#a855f7" />
        <StatCard icon="person-add"    label="New (7d)"     value={t.new_users_7d ?? '—'}  tint="#22d3ee" />
        <StatCard icon="cloud"         label="Dreams"       value={t.total_dreams ?? '—'}  tint="#ec4899" />
        <StatCard icon="earth"         label="Public"       value={t.public_dreams ?? '—'} tint="#34d399" />
        <StatCard icon="cash"          label="Revenue"      value={money(data.revenue?.totalCents)} tint="#f59e0b" />
        <StatCard icon="wallet"        label="Coins out"    value={(data.coins?.circulation ?? 0).toLocaleString('en-IN')} tint="#fbbf24" />
        <StatCard icon="notifications" label="Push reach"   value={data.push?.audience ?? 0} tint="#22d3ee" />
        <StatCard icon="star"          label="Rating"       value={`${data.ratings?.average ?? '0'}★`} tint="#fbbf24" />
        <StatCard icon="bug"           label="Open bugs"    value={data.bugs?.open ?? 0}   tint="#f87171" />
        <StatCard icon="ban"           label="Banned"       value={t.banned_users ?? 0}    tint="#fb7185" />
      </View>

      {/* Revenue & economy */}
      {rev ? (
        <View style={s.card}>
          <Text style={s.cardTitle}>💰 Revenue & economy</Text>
          <View style={s.revTop}>
            <View style={s.revBox}><Text style={s.revBig}>{money(rev.totalCents)}</Text><Text style={s.revLbl}>ALL TIME</Text></View>
            <View style={s.revBox}><Text style={s.revBig}>{money(rev.weekCents)}</Text><Text style={s.revLbl}>LAST 7 DAYS</Text></View>
            <View style={s.revBox}><Text style={s.revBig}>{money(rev.monthCents)}</Text><Text style={s.revLbl}>LAST 30 DAYS</Text></View>
          </View>
          <Text style={s.revMeta}>{rev.purchases} purchases · {rev.buyers} buyers · {rev.coinsSold.toLocaleString('en-IN')} coins sold</Text>

          {/* 14-day trend */}
          {rev.daily?.length ? (() => {
            const max = Math.max(...rev.daily.map((x) => x.cents), 1);
            return (
              <View style={s.trend}>
                {rev.daily.map((d2, i) => (
                  <View key={i} style={s.trendCol}>
                    <View style={[s.trendBar, { height: Math.max(3, (d2.cents / max) * 60) }]} />
                  </View>
                ))}
              </View>
            );
          })() : null}

          {/* coin flows */}
          <View style={s.flowRow}>
            <Text style={s.flowItem}>🎨 spent <Text style={s.flowN}>{rev.flows?.coins_spent ?? 0}</Text></Text>
            <Text style={s.flowItem}>↩︎ refunded <Text style={s.flowN}>{rev.flows?.coins_refunded ?? 0}</Text></Text>
            <Text style={s.flowItem}>🛡 granted <Text style={s.flowN}>{rev.flows?.coins_granted ?? 0}</Text></Text>
          </View>

          {/* top buyers */}
          {rev.topBuyers?.length ? (
            <>
              <Text style={s.cfgLabel}>TOP BUYERS</Text>
              {rev.topBuyers.map((b, i) => (
                <View key={b.username} style={s.buyerRow}>
                  <Text style={s.buyerRank}>{i + 1}</Text>
                  <Text style={s.buyerName} numberOfLines={1}>@{b.username}</Text>
                  <Text style={s.buyerCoins}>{b.coins.toLocaleString('en-IN')} 🪙</Text>
                  <Text style={s.buyerSpent}>{money(b.spentCents)}</Text>
                </View>
              ))}
            </>
          ) : <Text style={s.dim}>No purchases yet.</Text>}
        </View>
      ) : null}

      {/* System health */}
      <View style={s.card}>
        <Text style={s.cardTitle}>System health</Text>
        <View style={s.healthRow}>
          <View style={[s.dot, { backgroundColor: data.health?.status === 'ok' ? '#34d399' : '#f87171' }]} />
          <Text style={s.healthTxt}>{data.health?.status === 'ok' ? 'Operational' : 'Degraded'}</Text>
          <Text style={s.healthMeta}>· {data.health?.nodeEnv} · up {Math.floor((data.health?.uptimeSec||0)/60)}m · {data.health?.memMB}MB</Text>
        </View>
      </View>

      {/* Controls — app on/off & maintenance are superadmin-only */}
      {isSuper ? <View style={s.card}>
        <Text style={s.cardTitle}>Controls</Text>
        <View style={s.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.toggleLabel}>Maintenance mode</Text>
            <Text style={s.toggleHint}>Blocks the app for all users (503).</Text>
          </View>
          <Switch value={!!maint} onValueChange={(v) => setSetting('maintenance_mode', v)} trackColor={{ true: '#7c3aed', false: '#3a3450' }} thumbColor="#fff" />
        </View>
        <View style={s.divider} />
        <View style={s.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.toggleLabel}>App enabled</Text>
            <Text style={s.toggleHint}>Turn the whole app on / off.</Text>
          </View>
          <Switch value={appOn} onValueChange={(v) => setSetting('app_enabled', v)} trackColor={{ true: '#7c3aed', false: '#3a3450' }} thumbColor="#fff" />
        </View>
        <View style={s.divider} />
        <Text style={s.cfgLabel}>Maintenance message</Text>
        <TextInput style={[s.bInput, { minHeight: 56, textAlignVertical: 'top' }]} placeholder="Shown to users during maintenance…" placeholderTextColor={colors.muted} value={cfgMsg} onChangeText={setCfgMsg} multiline maxLength={300} />
        <Text style={s.cfgLabel}>Default AI dreams / day</Text>
        <TextInput style={s.bInput} placeholder="50" placeholderTextColor={colors.muted} value={cfgLimit} onChangeText={(v) => setCfgLimit(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" maxLength={4} />
        <TouchableOpacity style={s.cfgBtn} onPress={saveConfig} disabled={savingCfg} activeOpacity={0.85}>
          {savingCfg ? <ActivityIndicator color="#fff" /> : <Text style={s.cfgBtnTxt}>Save configuration</Text>}
        </TouchableOpacity>
      </View> : null}

      {/* Broadcast */}
      <View style={s.card}>
        <Text style={s.cardTitle}>Broadcast announcement</Text>
        <TextInput style={s.bInput} placeholder="Title (optional)" placeholderTextColor={colors.muted} value={bTitle} onChangeText={setBTitle} maxLength={140} />
        <TextInput style={[s.bInput, s.bArea]} placeholder="Message to all users…" placeholderTextColor={colors.muted} value={bMsg} onChangeText={setBMsg} multiline maxLength={1000} />
        <TouchableOpacity style={s.sendBtn} onPress={sendBroadcast} disabled={sending || !bMsg.trim()} activeOpacity={0.85}>
          <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.sendGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
            {sending ? <ActivityIndicator color="#fff" /> : <><Ionicons name="megaphone" size={16} color="#fff" /><Text style={s.sendTxt}>Send to all users</Text></>}
          </LinearGradient>
        </TouchableOpacity>
        {broadcasts.slice(0, 5).map((b) => (
          <View key={b.id} style={s.bcastRow}>
            <Ionicons name="radio" size={13} color={colors.accent} />
            <Text style={s.bcastTxt} numberOfLines={1}>{b.title ? `${b.title} — ` : ''}{b.message}</Text>
            <Text style={s.bcastN}>{b.recipients}</Text>
          </View>
        ))}
      </View>

      {/* Bug reports */}
      <View style={s.card}>
        <Text style={s.cardTitle}>Bug reports</Text>
        {bugs.length === 0 ? (
          <Text style={s.dim}>No bug reports.</Text>
        ) : bugs.slice(0, 20).map((b) => (
          <TouchableOpacity key={b.id} style={s.bugRow} onPress={() => cycleBug(b)} activeOpacity={0.7}>
            <View style={[s.badge, b.status === 'open' ? s.bOpen : b.status === 'in_progress' ? s.bProg : s.bDone]}>
              <Text style={s.badgeTxt}>{b.status.replace('_', ' ')}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.bugTitle} numberOfLines={1}>{b.title || b.description}</Text>
              <Text style={s.bugMeta} numberOfLines={1}>@{b.username || 'unknown'} · tap to advance</Text>
            </View>
          </TouchableOpacity>
        ))}
      </View>

      {/* Reports from the management team */}
      <View style={s.card}>
        <Text style={s.cardTitle}>Reports from team</Text>
        {teamReports.length === 0 ? (
          <Text style={s.dim}>No team reports.</Text>
        ) : teamReports.slice(0, 15).map((rp) => (
          <TouchableOpacity key={rp.id} style={s.bugRow} onPress={() => cycleTeamReport(rp)} activeOpacity={0.7}>
            <View style={[s.badge, rp.status === 'open' ? s.bOpen : rp.status === 'in_progress' ? s.bProg : s.bDone]}>
              <Text style={s.badgeTxt}>{rp.status.replace('_', ' ')}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.bugTitle} numberOfLines={1}>[{rp.type}] {rp.title || rp.body}</Text>
              <Text style={s.bugMeta} numberOfLines={1}>@{rp.reporter_username || 'team'} · tap to advance</Text>
            </View>
          </TouchableOpacity>
        ))}
      </View>

      {/* Audit log — recent admin activity */}
      <View style={s.card}>
        <View style={s.auditHead}>
          <Text style={s.cardTitle}>Recent admin activity</Text>
          <TouchableOpacity onPress={openAudit}><Text style={s.viewAll}>Search all ›</Text></TouchableOpacity>
        </View>
        {audit.length === 0 ? (
          <Text style={s.dim}>No activity yet.</Text>
        ) : audit.slice(0, 15).map((a) => (
          <View key={a.id} style={s.auditRow}>
            <View style={s.auditDot} />
            <View style={{ flex: 1 }}>
              <Text style={s.auditTxt} numberOfLines={2}>
                <Text style={s.auditWho}>@{a.admin_username || 'system'}</Text>
                {' '}{(a.action || '').replace(/_/g, ' ')}{a.detail ? ` · ${a.detail}` : ''}
              </Text>
              <Text style={s.auditTime}>{new Date(a.created_at).toLocaleString()}</Text>
            </View>
          </View>
        ))}
      </View>

      {/* Audit search modal */}
      <Modal visible={auditModal} transparent animationType="slide" onRequestClose={() => setAuditModal(false)}>
        <View style={s.modalWrap}>
          <View style={s.sheet}>
            <View style={s.sheetHead}>
              <Text style={s.cardTitle}>Audit log</Text>
              <TouchableOpacity onPress={() => setAuditModal(false)}><Ionicons name="close" size={22} color={colors.subtitle} /></TouchableOpacity>
            </View>
            <TextInput
              style={s.searchInput} placeholder="Search admin, action or detail…" placeholderTextColor={colors.muted}
              value={aSearch} onChangeText={(v) => { setASearch(v); }} onSubmitEditing={() => loadAudit(aSearch, 1)} returnKeyType="search"
            />
            <FlatList
              data={aEntries}
              keyExtractor={(a) => a.id}
              style={{ maxHeight: 420 }}
              onEndReached={() => { if (aHasMore && !aLoading) loadAudit(aSearch, aPage + 1); }}
              onEndReachedThreshold={0.4}
              ListEmptyComponent={!aLoading ? <Text style={s.dim}>No matching activity.</Text> : null}
              ListFooterComponent={aLoading ? <ActivityIndicator color="#a855f7" style={{ marginVertical: 14 }} /> : null}
              renderItem={({ item: a }) => (
                <View style={s.auditRow}>
                  <View style={s.auditDot} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.auditTxt}><Text style={s.auditWho}>@{a.admin_username || 'system'}</Text> {(a.action || '').replace(/_/g, ' ')}{a.detail ? ` · ${a.detail}` : ''}</Text>
                    <Text style={s.auditTime}>{new Date(a.created_at).toLocaleString()}</Text>
                  </View>
                </View>
              )}
            />
            <TouchableOpacity style={s.searchBtn} onPress={() => loadAudit(aSearch, 1)} activeOpacity={0.85}><Text style={s.searchBtnTxt}>Search</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  dim: { color: colors.subtitle, fontSize: 13 },
  scroll: { padding: 16, paddingBottom: 30 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { width: '31.5%', backgroundColor: colors.card, borderRadius: 16, padding: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  statVal: { color: '#fff', fontSize: 22, fontWeight: '900', marginTop: 6 },
  statLabel: { color: colors.subtitle, fontSize: 11, marginTop: 1 },
  card: { backgroundColor: colors.card, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: colors.border, marginTop: 14 },
  cardTitle: { color: '#fff', fontSize: 15, fontWeight: '800', marginBottom: 12 },
  healthRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  healthTxt: { color: '#fff', fontSize: 14, fontWeight: '700' },
  healthMeta: { color: colors.subtitle, fontSize: 11, flexShrink: 1 },
  toggleRow: { flexDirection: 'row', alignItems: 'center' },
  toggleLabel: { color: '#fff', fontSize: 14, fontWeight: '600' },
  toggleHint: { color: colors.subtitle, fontSize: 11, marginTop: 2 },
  divider: { height: 1, backgroundColor: colors.hairline, marginVertical: 12 },
  bugRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  bOpen: { backgroundColor: 'rgba(248,113,113,0.2)' },
  bProg: { backgroundColor: 'rgba(251,191,36,0.2)' },
  bDone: { backgroundColor: 'rgba(52,211,153,0.2)' },
  badgeTxt: { color: '#fff', fontSize: 10, fontWeight: '700', textTransform: 'capitalize' },
  bugTitle: { color: '#fff', fontSize: 13, fontWeight: '600' },
  bugMeta: { color: colors.subtitle, fontSize: 11, marginTop: 1 },
  auditRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 7 },
  auditDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginTop: 6 },
  auditTxt: { color: colors.textDim, fontSize: 12, lineHeight: 17 },
  auditWho: { color: '#fff', fontWeight: '700' },
  auditTime: { color: colors.muted, fontSize: 10, marginTop: 2 },
  cfgLabel: { color: colors.subtitle, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginTop: 12, marginBottom: 6 },
  cfgBtn: { backgroundColor: 'rgba(139,92,246,0.3)', borderRadius: 12, alignItems: 'center', paddingVertical: 12, marginTop: 14, borderWidth: 1, borderColor: colors.border },
  cfgBtnTxt: { color: '#fff', fontWeight: '800', fontSize: 14 },
  auditHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  viewAll: { color: colors.accent, fontSize: 12, fontWeight: '700' },
  modalWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#0e0a1f', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, paddingBottom: 28, maxHeight: '85%', borderWidth: 1, borderColor: colors.border },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  searchInput: { backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, paddingHorizontal: 14, height: 46, color: '#fff', borderWidth: 1, borderColor: colors.border, marginBottom: 12, fontSize: 14 },
  searchBtn: { backgroundColor: 'rgba(139,92,246,0.3)', borderRadius: 12, alignItems: 'center', paddingVertical: 12, marginTop: 12, borderWidth: 1, borderColor: colors.border },
  searchBtnTxt: { color: '#fff', fontWeight: '800', fontSize: 14 },
  bInput: { backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, color: '#fff', borderWidth: 1, borderColor: colors.border, marginBottom: 10, fontSize: 14 },
  bArea: { minHeight: 70, textAlignVertical: 'top' },
  sendBtn: { borderRadius: 50, overflow: 'hidden', marginTop: 2 },
  sendGrad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 13 },
  sendTxt: { color: '#fff', fontSize: 14, fontWeight: '800' },
  revTop: { flexDirection: 'row', gap: 8 },
  revBox: { flex: 1, backgroundColor: 'rgba(245,158,11,0.1)', borderRadius: 12, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(251,191,36,0.3)' },
  revBig: { color: '#fde68a', fontSize: 17, fontWeight: '900' },
  revLbl: { color: '#d6b97a', fontSize: 9, fontWeight: '800', letterSpacing: 0.6, marginTop: 3 },
  revMeta: { color: colors.subtitle, fontSize: 12, marginTop: 10, textAlign: 'center' },
  trend: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 64, marginTop: 14, justifyContent: 'space-between' },
  trendCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  trendBar: { width: '70%', borderRadius: 3, backgroundColor: '#f59e0b' },
  flowRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14, backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 12, padding: 12 },
  flowItem: { color: colors.subtitle, fontSize: 12 },
  flowN: { color: '#fff', fontWeight: '800' },
  buyerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  buyerRank: { color: colors.muted, fontSize: 12, fontWeight: '800', width: 16 },
  buyerName: { flex: 1, color: '#fff', fontSize: 13, fontWeight: '700' },
  buyerCoins: { color: '#fde68a', fontSize: 12, fontWeight: '700', marginRight: 10 },
  buyerSpent: { color: '#34d399', fontSize: 13, fontWeight: '900' },
  bcastRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 12, marginTop: 4 },
  bcastTxt: { flex: 1, color: colors.textDim, fontSize: 12 },
  bcastN: { color: colors.subtitle, fontSize: 11, fontWeight: '700' },
});

