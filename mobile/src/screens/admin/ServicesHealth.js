import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { adminServicesHealth, adminServicesUsage } from '../../services/api';
import { colors } from '../../utils/theme';

const STATUS = {
  up:             { color: '#22c55e', label: 'Live',         icon: 'checkmark-circle' },
  configured:     { color: '#22c55e', label: 'Configured',   icon: 'checkmark-circle-outline' },
  down:           { color: '#f87171', label: 'DOWN',         icon: 'alert-circle' },
  not_configured: { color: '#6b6b8a', label: 'Not set',      icon: 'ellipse-outline' },
};

// Green under 70%, amber 70–89%, red 90%+. Unknown limit → neutral.
const barColor = (pct) => (pct == null ? '#6b6b8a' : pct >= 90 ? '#f87171' : pct >= 70 ? '#fbbf24' : '#22c55e');
const fmt = (n) => {
  const v = Number(n);
  if (!isFinite(v)) return '—';
  if (v >= 1000) return v.toLocaleString();
  return String(v);
};

function UsageCard({ svc }) {
  return (
    <View style={s.uCard}>
      <View style={s.uHead}>
        <Text style={s.uName}>{svc.name}</Text>
        {svc.plan ? <Text style={s.uPlan}>{svc.plan}</Text> : null}
      </View>
      {!svc.configured ? (
        <Text style={s.uHint}>{svc.detail || 'Not configured'}</Text>
      ) : (
        <>
          {svc.metrics.map((m) => {
            const c = barColor(m.pct);
            return (
              <View key={m.label} style={s.metric}>
                <View style={s.metricTop}>
                  <Text style={s.metricLabel}>{m.label}</Text>
                  <Text style={[s.metricVal, m.pct >= 90 && { color: '#fca5a5' }]}>
                    {fmt(m.used)}{m.limit != null ? ` / ${fmt(m.limit)}` : ''} {m.unit}
                    {m.pct != null ? `  ·  ${m.pct}%` : ''}
                  </Text>
                </View>
                {m.limit != null ? (
                  <View style={s.track}><View style={[s.fill, { width: `${Math.max(2, m.pct)}%`, backgroundColor: c }]} /></View>
                ) : null}
              </View>
            );
          })}
          {svc.detail ? <Text style={s.uNote}>{svc.detail}</Text> : null}
        </>
      )}
    </View>
  );
}

export default function ServicesHealth() {
  const [data, setData] = useState(null);
  const [usage, setUsage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [h, u] = await Promise.allSettled([adminServicesHealth(), adminServicesUsage()]);
      setData(h.status === 'fulfilled' ? h.value.data : { services: [], error: true });
      setUsage(u.status === 'fulfilled' ? u.value.data : { services: [], error: true });
    } finally { setLoading(false); setRefreshing(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const services = data?.services || [];
  const anyDown = services.some((sv) => sv.status === 'down');
  const groups = [...new Set(services.map((sv) => sv.group))];
  const usageServices = usage?.services || [];

  if (loading) return <View style={s.center}><ActivityIndicator color="#a855f7" /></View>;

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor="#a855f7" />}
    >
      {/* Overall banner */}
      <View style={[s.banner, { backgroundColor: anyDown ? 'rgba(248,113,113,0.12)' : 'rgba(34,197,94,0.12)', borderColor: anyDown ? 'rgba(248,113,113,0.4)' : 'rgba(34,197,94,0.4)' }]}>
        <Ionicons name={anyDown ? 'warning' : 'shield-checkmark'} size={22} color={anyDown ? '#f87171' : '#22c55e'} />
        <Text style={[s.bannerTxt, { color: anyDown ? '#fca5a5' : '#86efac' }]}>
          {anyDown ? 'A service is DOWN — check below' : 'All systems operational'}
        </Text>
        <TouchableOpacity onPress={() => { setRefreshing(true); load(); }} style={s.refresh}><Ionicons name="refresh" size={18} color={colors.text} /></TouchableOpacity>
      </View>

      {/* Usage & limits */}
      {usageServices.length ? (
        <>
          <Text style={s.group}>USAGE &amp; LIMITS</Text>
          {usageServices.map((svc) => <UsageCard key={svc.key} svc={svc} />)}
        </>
      ) : null}

      {/* Status */}
      {groups.map((g) => (
        <View key={g}>
          <Text style={s.group}>{g.toUpperCase()}</Text>
          {services.filter((x) => x.group === g).map((sv) => {
            const st = STATUS[sv.status] || STATUS.not_configured;
            return (
              <View key={sv.name} style={s.row}>
                <Ionicons name={st.icon} size={18} color={st.color} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={s.name}>{sv.name}</Text>
                  {sv.detail ? <Text style={s.detail} numberOfLines={1}>{sv.detail}</Text> : null}
                </View>
                {sv.latencyMs != null ? <Text style={s.latency}>{sv.latencyMs}ms</Text> : null}
                <Text style={[s.status, { color: st.color }]}>{st.label}</Text>
              </View>
            );
          })}
        </View>
      ))}

      {data?.checkedAt ? <Text style={s.checkedAt}>Last checked {new Date(data.checkedAt).toLocaleTimeString()}</Text> : null}
      <Text style={s.note}>Usage is cached ~15 min and refreshed from each provider's API. Core services are live-pinged; AI/Comms show whether the key is configured (not pinged, to avoid using quota).</Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 40 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 18 },
  bannerTxt: { flex: 1, fontSize: 14, fontWeight: '800' },
  refresh: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  group: { color: colors.subtitle, fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginTop: 10, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 12, padding: 13, marginBottom: 8, borderWidth: 1, borderColor: colors.border },
  name: { color: colors.text, fontSize: 14, fontWeight: '700' },
  detail: { color: '#f87171', fontSize: 11, marginTop: 2 },
  latency: { color: colors.muted, fontSize: 12, marginRight: 10 },
  status: { fontSize: 12, fontWeight: '800' },
  checkedAt: { color: colors.muted, fontSize: 11, textAlign: 'center', marginTop: 14 },
  note: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 8, fontStyle: 'italic' },
  // Usage cards
  uCard: { backgroundColor: colors.card, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: colors.border },
  uHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  uName: { color: colors.text, fontSize: 14, fontWeight: '800' },
  uPlan: { color: '#a855f7', fontSize: 10, fontWeight: '800', letterSpacing: 0.5, backgroundColor: 'rgba(168,85,247,0.14)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20, overflow: 'hidden' },
  uHint: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  uNote: { color: colors.muted, fontSize: 10.5, marginTop: 4, fontStyle: 'italic' },
  metric: { marginBottom: 11 },
  metricTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 },
  metricLabel: { color: colors.subtitle, fontSize: 12, fontWeight: '700' },
  metricVal: { color: colors.text, fontSize: 11.5, fontWeight: '600', fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  fill: { height: 6, borderRadius: 4 },
});
