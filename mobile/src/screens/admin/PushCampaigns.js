import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator,
  TextInput, Switch, Modal, Alert, RefreshControl, Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import {
  adminPushStats, adminPushCampaigns, adminPushCreate, adminPushUpdate,
  adminPushDelete, adminPushSend, adminPushConfig, adminPushSetConfig, adminPushRuns,
} from '../../services/api';
import { colors } from '../../utils/theme';
import haptics from '../../utils/haptics';

const DEEP_LINKS = ['', 'Feed', 'Record', 'CoinStore', 'Map', 'Notifications'];
const hh = (h, m) => { const ap = h >= 12 ? 'PM' : 'AM'; const h12 = h % 12 || 12; return `${h12}:${String(m).padStart(2, '0')} ${ap}`; };
const ago = (d) => { if (!d) return 'never'; const s = Math.floor((Date.now() - new Date(d)) / 1000); if (s < 60) return 'just now'; const m = Math.floor(s / 60); if (m < 60) return `${m}m ago`; const h = Math.floor(m / 60); if (h < 24) return `${h}h ago`; return `${Math.floor(h / 24)}d ago`; };

export default function PushCampaigns() {
  const [tab, setTab] = useState('messages'); // messages | schedule | history
  const [stats, setStats] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [config, setConfig] = useState(null);
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState(null); // campaign obj or {} for new

  const load = useCallback(async () => {
    try {
      const [s, c, cf, r] = await Promise.all([adminPushStats(), adminPushCampaigns(), adminPushConfig(), adminPushRuns()]);
      setStats(s.data); setCampaigns(c.data.campaigns || []); setConfig(cf.data.config); setRuns(r.data.runs || []);
    } catch (_) {} finally { setLoading(false); setRefreshing(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const sendNow = (c) => {
    Alert.alert('Send now?', `Send “${c.title}” to all opted-in users immediately?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Send', onPress: async () => {
        haptics.medium();
        try { const { data } = await adminPushSend(c.id); Alert.alert('Sent ✓', `Delivered to ${data.success}/${data.recipients} devices.`); load(); }
        catch (e) { Alert.alert('Failed', e.response?.data?.error || 'Could not send'); }
      } },
    ]);
  };
  const toggleActive = async (c) => { haptics.select(); try { await adminPushUpdate(c.id, { active: !c.active }); load(); } catch (_) {} };
  const del = (c) => Alert.alert('Delete message?', c.title, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => { try { await adminPushDelete(c.id); load(); } catch (_) {} } },
  ]);

  const saveConfig = async (patch) => {
    setConfig((c) => ({ ...c, ...patch }));
    try { await adminPushSetConfig(patch); } catch (_) { load(); }
  };

  if (loading) return <View style={s.center}><ActivityIndicator color="#a855f7" /></View>;

  return (
    <View style={{ flex: 1 }}>
      {/* Stats */}
      <View style={s.statsRow}>
        <Stat n={stats?.audience ?? 0} label="OPTED-IN" />
        <Stat n={stats?.delivered ?? 0} label="DELIVERED" />
        <Stat n={stats?.campaigns?.active ?? 0} label="ACTIVE MSGS" />
      </View>

      {/* Sub-tabs */}
      <View style={s.subTabs}>
        {[['messages', 'Messages'], ['schedule', 'Schedule'], ['history', 'History']].map(([k, l]) => (
          <TouchableOpacity key={k} style={[s.subTab, tab === k && s.subTabOn]} onPress={() => { haptics.select(); setTab(k); }}>
            <Text style={[s.subTabTxt, tab === k && s.subTabTxtOn]}>{l}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 50 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor="#a855f7" />}>

        {tab === 'messages' && (
          <>
            <TouchableOpacity style={s.newBtn} onPress={() => setEditing({ title: '', body: '', deep_link: '', active: true })} activeOpacity={0.85}>
              <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.newGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                <Ionicons name="add" size={18} color="#fff" /><Text style={s.newTxt}>New message</Text>
              </LinearGradient>
            </TouchableOpacity>
            {campaigns.map((c) => (
              <View key={c.id} style={[s.card, !c.active && { opacity: 0.55 }]}>
                <View style={s.cardHead}>
                  <Text style={s.cardTitle} numberOfLines={1}>{c.title}</Text>
                  <Switch value={c.active} onValueChange={() => toggleActive(c)} trackColor={{ true: '#7c3aed', false: '#3a3450' }} thumbColor="#fff" />
                </View>
                <Text style={s.cardBody} numberOfLines={2}>{c.body}</Text>
                <View style={s.cardMeta}>
                  {c.deep_link ? <View style={s.chip}><Ionicons name="link" size={10} color="#a78bfa" /><Text style={s.chipTxt}>{c.deep_link}</Text></View> : null}
                  <Text style={s.metaDim}>sent {c.send_count}× · {ago(c.last_sent_at)}</Text>
                </View>
                <View style={s.cardActions}>
                  <TouchableOpacity style={s.actBtn} onPress={() => sendNow(c)}><Ionicons name="send" size={14} color="#34d399" /><Text style={[s.actTxt, { color: '#34d399' }]}>Send now</Text></TouchableOpacity>
                  <TouchableOpacity style={s.actBtn} onPress={() => setEditing(c)}><Ionicons name="create-outline" size={15} color="#a78bfa" /><Text style={[s.actTxt, { color: '#a78bfa' }]}>Edit</Text></TouchableOpacity>
                  <TouchableOpacity style={s.actBtn} onPress={() => del(c)}><Ionicons name="trash-outline" size={15} color="#f87171" /><Text style={[s.actTxt, { color: '#f87171' }]}>Delete</Text></TouchableOpacity>
                </View>
              </View>
            ))}
            {campaigns.length === 0 ? <Text style={s.dim}>No messages yet. Add one above.</Text> : null}
          </>
        )}

        {tab === 'schedule' && config && (
          <>
            <View style={s.schedCard}>
              <View style={s.schedRow}>
                <View><Text style={s.schedTitle}>Daily auto-send</Text><Text style={s.schedSub}>One rotating message every day</Text></View>
                <Switch value={config.enabled} onValueChange={(v) => saveConfig({ enabled: v })} trackColor={{ true: '#22c55e', false: '#3a3450' }} thumbColor="#fff" />
              </View>
            </View>

            <Text style={s.lbl}>SEND TIME (IST)</Text>
            <View style={s.timeRow}>
              <Stepper label="Hour" value={config.hour} min={0} max={23} onChange={(v) => saveConfig({ hour: v })} />
              <Stepper label="Min" value={config.minute} min={0} max={59} step={5} onChange={(v) => saveConfig({ minute: v })} />
              <View style={s.timeDisplay}><Text style={s.timeBig}>{hh(config.hour, config.minute)}</Text><Text style={s.schedSub}>IST daily</Text></View>
            </View>

            <Text style={s.lbl}>ROTATION</Text>
            <View style={s.rotRow}>
              {[['sequential', 'Sequential', 'In order, looping'], ['random', 'Random', 'Pick at random']].map(([k, t, d]) => (
                <TouchableOpacity key={k} style={[s.rotOpt, config.rotation === k && s.rotOptOn]} onPress={() => saveConfig({ rotation: k })} activeOpacity={0.85}>
                  <Ionicons name={config.rotation === k ? 'radio-button-on' : 'radio-button-off'} size={16} color={config.rotation === k ? '#a855f7' : colors.muted} />
                  <View style={{ marginLeft: 8 }}><Text style={[s.rotTitle, config.rotation === k && { color: '#fff' }]}>{t}</Text><Text style={s.schedSub}>{d}</Text></View>
                </TouchableOpacity>
              ))}
            </View>

            <View style={[s.banner, { backgroundColor: config.enabled ? 'rgba(34,197,94,0.1)' : 'rgba(255,255,255,0.04)', borderColor: config.enabled ? 'rgba(34,197,94,0.4)' : colors.border }]}>
              <Ionicons name={config.enabled ? 'notifications' : 'notifications-off-outline'} size={18} color={config.enabled ? '#22c55e' : colors.muted} />
              <Text style={[s.bannerTxt, { color: config.enabled ? '#86efac' : colors.subtitle }]}>
                {config.enabled ? `Auto-send ON — next at ${hh(config.hour, config.minute)} IST` : 'Auto-send is OFF — only manual “Send now” works'}
              </Text>
            </View>
          </>
        )}

        {tab === 'history' && (
          <>
            {runs.map((r) => (
              <View key={r.id} style={s.runRow}>
                <Ionicons name={r.trigger === 'scheduled' ? 'time' : 'flash'} size={16} color={r.trigger === 'scheduled' ? '#22d3ee' : '#fbbf24'} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={s.runTitle} numberOfLines={1}>{r.title}</Text>
                  <Text style={s.metaDim}>{r.trigger} · by {r.sent_by || '—'} · {ago(r.sent_at)}</Text>
                </View>
                <Text style={s.runStat}>{r.success}/{r.recipients}</Text>
              </View>
            ))}
            {runs.length === 0 ? <Text style={s.dim}>No campaigns sent yet.</Text> : null}
          </>
        )}
      </ScrollView>

      <EditModal campaign={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
    </View>
  );
}

function EditModal({ campaign, onClose, onSaved }) {
  const [f, setF] = useState({ title: '', body: '', deep_link: '', active: true });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (campaign) setF({ title: campaign.title || '', body: campaign.body || '', deep_link: campaign.deep_link || '', active: campaign.active !== false }); }, [campaign]);
  if (!campaign) return null;
  const isNew = !campaign.id;

  const save = async () => {
    if (!f.title.trim() || !f.body.trim()) { Alert.alert('Required', 'Title and body are needed.'); return; }
    setBusy(true);
    try {
      if (isNew) await adminPushCreate({ title: f.title.trim(), body: f.body.trim(), deep_link: f.deep_link || null });
      else await adminPushUpdate(campaign.id, { title: f.title.trim(), body: f.body.trim(), deep_link: f.deep_link || null, active: f.active });
      onSaved();
    } catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed'); } finally { setBusy(false); }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.modalWrap}>
        <View style={s.sheet}>
          <View style={s.handle} />
          <Text style={s.sheetTitle}>{isNew ? 'New message' : 'Edit message'}</Text>
          <Text style={s.lbl}>TITLE</Text>
          <TextInput style={s.input} value={f.title} onChangeText={(v) => setF((p) => ({ ...p, title: v }))} placeholder="Your dreams miss you 🌙" placeholderTextColor={colors.muted} maxLength={120} />
          <Text style={s.lbl}>BODY</Text>
          <TextInput style={[s.input, { height: 70 }]} value={f.body} onChangeText={(v) => setF((p) => ({ ...p, body: v }))} placeholder="Come back and capture last night’s dream…" placeholderTextColor={colors.muted} multiline maxLength={240} />
          <Text style={s.lbl}>OPENS (deep link)</Text>
          <View style={s.linkRow}>
            {DEEP_LINKS.map((dl) => (
              <TouchableOpacity key={dl || 'none'} style={[s.linkChip, f.deep_link === dl && s.linkChipOn]} onPress={() => setF((p) => ({ ...p, deep_link: dl }))}>
                <Text style={[s.linkChipTxt, f.deep_link === dl && { color: '#fff' }]}>{dl || 'None'}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity style={s.saveBtn} onPress={save} disabled={busy} activeOpacity={0.85}>
            <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.saveGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.saveTxt}>{isNew ? 'Create message' : 'Save changes'}</Text>}
            </LinearGradient>
          </TouchableOpacity>
          <TouchableOpacity style={s.cancel} onPress={onClose}><Text style={s.cancelTxt}>Cancel</Text></TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const Stat = ({ n, label }) => (
  <View style={s.stat}><Text style={s.statN}>{Number(n).toLocaleString()}</Text><Text style={s.statL}>{label}</Text></View>
);
const Stepper = ({ label, value, min, max, step = 1, onChange }) => (
  <View style={s.stepper}>
    <Text style={s.stepLbl}>{label}</Text>
    <View style={s.stepRow}>
      <TouchableOpacity onPress={() => onChange(Math.max(min, value - step))} style={s.stepBtn}><Ionicons name="remove" size={16} color="#fff" /></TouchableOpacity>
      <Text style={s.stepVal}>{String(value).padStart(2, '0')}</Text>
      <TouchableOpacity onPress={() => onChange(Math.min(max, value + step))} style={s.stepBtn}><Ionicons name="add" size={16} color="#fff" /></TouchableOpacity>
    </View>
  </View>
);

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 40 },
  dim: { color: colors.subtitle, fontSize: 13, textAlign: 'center', marginTop: 24 },
  statsRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 10 },
  stat: { flex: 1, backgroundColor: colors.card, borderRadius: 12, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  statN: { color: '#fff', fontSize: 19, fontWeight: '900' },
  statL: { color: colors.subtitle, fontSize: 9.5, fontWeight: '700', letterSpacing: 0.8, marginTop: 3 },
  subTabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  subTab: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  subTabOn: { backgroundColor: 'rgba(139,92,246,0.25)', borderColor: colors.borderBright },
  subTabTxt: { color: colors.subtitle, fontWeight: '700', fontSize: 13 },
  subTabTxtOn: { color: '#fff' },
  newBtn: { borderRadius: 12, overflow: 'hidden', marginBottom: 14 },
  newGrad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12 },
  newTxt: { color: '#fff', fontWeight: '800', fontSize: 14 },
  card: { backgroundColor: colors.card, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: colors.border },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  cardTitle: { flex: 1, color: '#fff', fontSize: 15, fontWeight: '800' },
  cardBody: { color: colors.textDim, fontSize: 13, lineHeight: 18, marginTop: 6 },
  cardMeta: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(139,92,246,0.16)', borderRadius: 20, paddingHorizontal: 8, paddingVertical: 3 },
  chipTxt: { color: '#c4b5fd', fontSize: 11, fontWeight: '700' },
  metaDim: { color: colors.muted, fontSize: 11.5 },
  cardActions: { flexDirection: 'row', gap: 18, marginTop: 12, borderTopWidth: 1, borderTopColor: colors.hairline, paddingTop: 10 },
  actBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  actTxt: { fontSize: 12.5, fontWeight: '700' },
  schedCard: { backgroundColor: colors.card, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: colors.border },
  schedRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  schedTitle: { color: '#fff', fontSize: 15, fontWeight: '800' },
  schedSub: { color: colors.subtitle, fontSize: 11.5, marginTop: 2 },
  lbl: { color: colors.subtitle, fontSize: 11, fontWeight: '800', letterSpacing: 1, marginTop: 18, marginBottom: 8 },
  timeRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  stepper: { backgroundColor: colors.card, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  stepLbl: { color: colors.muted, fontSize: 10, fontWeight: '700', marginBottom: 6 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(139,92,246,0.3)', alignItems: 'center', justifyContent: 'center' },
  stepVal: { color: '#fff', fontSize: 17, fontWeight: '900', width: 28, textAlign: 'center' },
  timeDisplay: { flex: 1, alignItems: 'center' },
  timeBig: { color: '#fde68a', fontSize: 20, fontWeight: '900' },
  rotRow: { gap: 10 },
  rotOpt: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 12, padding: 13, borderWidth: 1, borderColor: colors.border },
  rotOptOn: { borderColor: colors.borderBright, backgroundColor: 'rgba(139,92,246,0.1)' },
  rotTitle: { color: colors.textDim, fontSize: 14, fontWeight: '800' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, padding: 13, marginTop: 18 },
  bannerTxt: { flex: 1, fontSize: 12.5, fontWeight: '700' },
  runRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: colors.border },
  runTitle: { color: '#fff', fontSize: 13.5, fontWeight: '700' },
  runStat: { color: '#34d399', fontSize: 13, fontWeight: '900' },
  modalWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#0e0a1f', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 28, borderWidth: 1, borderColor: colors.border },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)', alignSelf: 'center', marginBottom: 14 },
  sheetTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  input: { backgroundColor: colors.card, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, color: '#fff', borderWidth: 1, borderColor: colors.border, fontSize: 14 },
  linkRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  linkChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  linkChipOn: { backgroundColor: 'rgba(139,92,246,0.3)', borderColor: colors.borderBright },
  linkChipTxt: { color: colors.subtitle, fontSize: 12.5, fontWeight: '700' },
  saveBtn: { borderRadius: 50, overflow: 'hidden', marginTop: 20 },
  saveGrad: { alignItems: 'center', paddingVertical: 14 },
  saveTxt: { color: '#fff', fontSize: 15, fontWeight: '800' },
  cancel: { alignItems: 'center', paddingVertical: 12, marginTop: 4 },
  cancelTxt: { color: colors.subtitle, fontSize: 14, fontWeight: '700' },
});
