import React, { useEffect, useState, useCallback } from 'react';
import { adminApi } from '../adminApi';
import AdminShell from '../AdminShell.jsx';

const STATUS = {
  up:             { color: '#22c55e', label: 'Live' },
  configured:     { color: '#22c55e', label: 'Configured' },
  down:           { color: '#f87171', label: 'DOWN' },
  not_configured: { color: '#6b6b8a', label: 'Not set' },
};

// Green under 70%, amber 70–89%, red 90%+. Unknown limit → neutral.
const barColor = (pct) => (pct == null ? '#6b6b8a' : pct >= 90 ? '#f87171' : pct >= 70 ? '#fbbf24' : '#22c55e');
const fmt = (n) => { const v = Number(n); if (!isFinite(v)) return '—'; return v >= 1000 ? v.toLocaleString() : String(v); };

function UsageCard({ svc }) {
  return (
    <div className="adm-card" style={{ padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: svc.configured ? 12 : 6 }}>
        <div style={{ fontWeight: 800, fontSize: 15 }}>{svc.name}</div>
        {svc.plan ? <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: 0.5, color: '#c4b5fd', background: 'rgba(168,85,247,0.14)', padding: '3px 9px', borderRadius: 20 }}>{svc.plan}</span> : null}
      </div>
      {!svc.configured ? (
        <div style={{ color: '#8b87a3', fontSize: 12.5, lineHeight: 1.5 }}>{svc.detail || 'Not configured'}</div>
      ) : (
        <>
          {svc.metrics.map((m) => (
            <div key={m.label} style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                <span style={{ color: '#a9a4c0', fontSize: 12.5, fontWeight: 700 }}>{m.label}</span>
                <span style={{ fontSize: 12, fontWeight: 600, fontVariant: 'tabular-nums', color: m.pct >= 90 ? '#fca5a5' : '#e5e0f0' }}>
                  {fmt(m.used)}{m.limit != null ? ` / ${fmt(m.limit)}` : ''} {m.unit}{m.pct != null ? `  ·  ${m.pct}%` : ''}
                </span>
              </div>
              {m.limit != null ? (
                <div style={{ height: 7, borderRadius: 5, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                  <div style={{ height: '100%', borderRadius: 5, width: `${Math.max(2, m.pct)}%`, background: barColor(m.pct), transition: 'width .5s ease' }} />
                </div>
              ) : null}
            </div>
          ))}
          {svc.detail ? <div style={{ color: '#8b87a3', fontSize: 11, fontStyle: 'italic', marginTop: 2 }}>{svc.detail}</div> : null}
        </>
      )}
    </div>
  );
}

export default function AdminSystem() {
  const [health, setHealth] = useState(null);
  const [usage, setUsage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (fresh = false) => {
    setRefreshing(true);
    const [h, u] = await Promise.allSettled([adminApi.servicesHealth(), adminApi.servicesUsage(fresh)]);
    setHealth(h.status === 'fulfilled' ? h.value : { services: [] });
    setUsage(u.status === 'fulfilled' ? u.value : { services: [] });
    setLoading(false); setRefreshing(false);
  }, []);
  useEffect(() => { load(false); }, [load]);

  const services = health?.services || [];
  const anyDown = services.some((sv) => sv.status === 'down');
  const groups = [...new Set(services.map((sv) => sv.group))];
  const usageServices = usage?.services || [];

  if (loading) return <AdminShell title="Services"><div className="adm-loading"><span className="adm-spin" /></div></AdminShell>;

  return (
    <AdminShell title="Services" subtitle="Live status + usage against plan limits">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18, flexWrap: 'wrap' }}>
        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 16px', borderRadius: 12,
          background: anyDown ? 'rgba(248,113,113,0.12)' : 'rgba(34,197,94,0.12)',
          border: `1px solid ${anyDown ? 'rgba(248,113,113,0.4)' : 'rgba(34,197,94,0.4)'}`,
          color: anyDown ? '#fca5a5' : '#86efac', fontWeight: 800, fontSize: 14,
        }}>
          {anyDown ? '⚠ A service is DOWN' : '✓ All systems operational'}
        </div>
        <button className="adm-btn" onClick={() => load(true)} disabled={refreshing}>
          {refreshing ? 'Refreshing…' : '↻ Refresh now'}
        </button>
      </div>

      {/* Usage & limits */}
      {usageServices.length ? (
        <>
          <div className="adm-section-label" style={{ margin: '4px 0 10px', color: '#8b87a3', fontSize: 11, fontWeight: 800, letterSpacing: 1.2 }}>USAGE &amp; LIMITS</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14, marginBottom: 24 }}>
            {usageServices.map((svc) => <UsageCard key={svc.key} svc={svc} />)}
          </div>
        </>
      ) : null}

      {/* Status list */}
      {groups.map((g) => (
        <div key={g}>
          <div style={{ margin: '4px 0 10px', color: '#8b87a3', fontSize: 11, fontWeight: 800, letterSpacing: 1.2 }}>{g.toUpperCase()}</div>
          <div className="adm-card" style={{ padding: 6, marginBottom: 16 }}>
            {services.filter((x) => x.group === g).map((sv) => {
              const st = STATUS[sv.status] || STATUS.not_configured;
              return (
                <div key={sv.name} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 12px', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <span style={{ width: 9, height: 9, borderRadius: '50%', background: st.color, flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>{sv.name}</div>
                    {sv.detail ? <div style={{ color: '#f87171', fontSize: 11, marginTop: 2 }}>{sv.detail}</div> : null}
                  </div>
                  {sv.latencyMs != null ? <span style={{ color: '#8b87a3', fontSize: 12 }}>{sv.latencyMs}ms</span> : null}
                  <span style={{ color: st.color, fontSize: 12, fontWeight: 800 }}>{st.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      <div style={{ color: '#8b87a3', fontSize: 11.5, lineHeight: 1.6, fontStyle: 'italic', marginTop: 6 }}>
        Usage is cached ~15 min and pulled from each provider's API. Core services are live-pinged; AI/Comms show whether the key is configured (not pinged, to avoid burning quota).
        {usage?.fetchedAt ? `  ·  Usage as of ${new Date(usage.fetchedAt).toLocaleTimeString()}.` : ''}
      </div>
    </AdminShell>
  );
}
