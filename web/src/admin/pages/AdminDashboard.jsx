import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../adminApi';
import AdminShell from '../AdminShell.jsx';
import { MultiLine, VBars, Donut, Spark, HBars } from '../components/Charts.jsx';
import { timeAgo } from '../../components/JournalCard.jsx';

const rupees = (cents) => `₹${Math.round((cents || 0) / 100).toLocaleString('en-IN')}`;
const num = (n) => Number(n || 0).toLocaleString();

const FLAGS = { India: '🇮🇳', 'United States': '🇺🇸', 'United Kingdom': '🇬🇧', Indonesia: '🇮🇩', Brazil: '🇧🇷', Canada: '🇨🇦', Australia: '🇦🇺', Germany: '🇩🇪', UAE: '🇦🇪', Singapore: '🇸🇬' };

function Kpi({ icon, tone, label, value, delta, spark, sparkColor, onClick }) {
  const up = delta != null && delta >= 0;
  return (
    <button className="adm-kpi" onClick={onClick} disabled={!onClick}>
      <div className="adm-kpi-top">
        <div className={'adm-stat-ico ' + (tone || '')}>{icon}</div>
        {spark ? <Spark values={spark} color={sparkColor || '#34d399'} /> : null}
      </div>
      <div className="adm-kpi-label">{label}</div>
      <div className="adm-kpi-value">{value}</div>
      {delta != null ? (
        <div className={'adm-delta ' + (up ? 'up' : 'down')}>{up ? '↑' : '↓'} {Math.abs(delta)}% <span>vs last 30 days</span></div>
      ) : <div className="adm-delta none">&nbsp;</div>}
    </button>
  );
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [o, setO] = useState(null);
  const [err, setErr] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    adminApi.overview().then(setO).catch(() => setErr(true)).finally(() => setLoading(false));
  }, []);

  if (loading) return <AdminShell title="Dashboard" subtitle="Overview of your Hallune app"><div className="adm-loading"><span className="adm-spin" /></div></AdminShell>;
  if (err || !o) return <AdminShell title="Dashboard"><div className="adm-card adm-empty" style={{ padding: 40 }}>Couldn’t load the overview.</div></AdminShell>;

  const t = o.totals, d = o.deltas, ai = o.ai, sys = o.system;
  const signupSpark = o.series.map((r) => r.signups);
  const dreamSpark = o.series.map((r) => r.dreams);
  const revSpark = o.revenueSeries.map((r) => Math.round(Number(r.cents) / 100));
  const growthSeries = [
    { name: 'Signups', color: '#a78bfa', values: o.series.map((r) => ({ x: r.day, y: r.signups })) },
    { name: 'Dreams', color: '#22d3ee', values: o.series.map((r) => ({ x: r.day, y: r.dreams })) },
  ];
  const revBars = o.revenueSeries.map((r) => ({ x: r.day, y: Math.round(Number(r.cents) / 100) }));
  const donutItems = (o.categories || []).map((c) => ({ label: c.name, value: c.n }));
  const countryItems = (o.countries || []).map((c) => ({ label: `${FLAGS[c.name] || '🌐'} ${c.name}`, value: c.n }));

  return (
    <AdminShell title="Dashboard" subtitle="Overview of your Hallune app">
      {/* KPI row */}
      <div className="adm-kpis">
        <Kpi icon="👥" tone="blue" label="Total Users" value={num(t.users)} delta={d.users} spark={signupSpark} sparkColor="#60a5fa" onClick={() => navigate('/admin/users')} />
        <Kpi icon="📶" tone="green" label="DAU / WAU" value={`${num(t.dau)} / ${num(t.wau)}`} />
        <Kpi icon="✨" tone="cyan" label="New Signups (30d)" value={num(t.newUsers30d)} delta={d.users} />
        <Kpi icon="💰" tone="gold" label="Revenue" value={rupees(t.revenueTotalCents)} delta={d.revenue} spark={revSpark} sparkColor="#fbbf24" onClick={() => navigate('/admin/payments')} />
        <Kpi icon="🤖" tone="purple" label="AI Generations (30d)" value={num(ai.generations)} delta={d.ai} />
        <Kpi icon="🌙" tone="indigo" label="Dreams Posted" value={num(t.dreams)} delta={d.dreams} spark={dreamSpark} sparkColor="#22d3ee" onClick={() => navigate('/admin/dreams')} />
        <Kpi icon="🪙" tone="amber" label="Coins Circulating" value={num(t.coinCirculation)} />
        <Kpi icon="🚩" tone="red" label="Reports Pending" value={num(t.pendingReports)} onClick={() => navigate('/admin/moderation')} />
      </div>

      {/* Charts row */}
      <div className="adm-grid-c3">
        <div className="adm-card span2">
          <div className="adm-card-head"><h3>User Growth</h3><span className="adm-card-sub">Last 30 days</span></div>
          <MultiLine series={growthSeries} height={210} />
        </div>
        <div className="adm-card">
          <div className="adm-card-head"><h3>Top Dream Categories</h3><span className="adm-card-sub">30 days</span></div>
          <Donut items={donutItems} />
        </div>
      </div>

      <div className="adm-grid-c3">
        <div className="adm-card span2">
          <div className="adm-card-head"><h3>Revenue Overview</h3><div><span className="adm-rev-big">{rupees(t.revenueMonthCents)}</span> <span className={'adm-delta ' + (d.revenue >= 0 ? 'up' : 'down')} style={{ display: 'inline-flex' }}>{d.revenue >= 0 ? '↑' : '↓'} {Math.abs(d.revenue)}%</span></div></div>
          <VBars data={revBars} height={190} valueFmt={(v) => `₹${v >= 1000 ? (v / 1000).toFixed(1) + 'k' : v}`} />
        </div>
        <div className="adm-card">
          <div className="adm-card-head"><h3>Top Countries</h3></div>
          {countryItems.length ? <HBars items={countryItems} color="#8b5cf6" /> : <div className="adm-empty">No country data yet.</div>}
        </div>
      </div>

      {/* Activity row */}
      <div className="adm-grid-3">
        <div className="adm-card">
          <div className="adm-card-head"><h3>Recent Signups</h3><button className="adm-viewall" onClick={() => navigate('/admin/users')}>View all</button></div>
          <div className="adm-mini-list">
            {o.recentUsers.length === 0 ? <div className="adm-empty">No users.</div> : o.recentUsers.map((u) => (
              <button key={u.id} className="adm-mini-row" onClick={() => navigate(`/admin/users?id=${u.id}`)}>
                {u.avatar_url ? <img className="adm-mini-av img" src={u.avatar_url} alt="" /> : <div className="adm-mini-av">{(u.username || '?')[0].toUpperCase()}</div>}
                <div className="adm-mini-body"><div className="adm-mini-name">{u.full_name || u.username}</div><div className="adm-mini-sub">{u.email || `@${u.username}`}</div></div>
                <span className="adm-dim" style={{ fontSize: 11, flexShrink: 0 }}>{timeAgo(u.created_at)}</span>
                <span className={'adm-live-dot ' + (u.account_status === 'active' ? 'ok' : 'bad')} />
              </button>
            ))}
          </div>
        </div>

        <div className="adm-card">
          <div className="adm-card-head"><h3>Recent Dreams</h3><button className="adm-viewall" onClick={() => navigate('/admin/dreams')}>View all</button></div>
          <div className="adm-mini-list">
            {o.recentDreams.length === 0 ? <div className="adm-empty">No dreams.</div> : o.recentDreams.map((dr) => (
              <button key={dr.id} className="adm-mini-row" onClick={() => navigate(`/admin/dreams?id=${dr.id}`)}>
                {dr.image_url ? <img className="adm-mini-av img sq" src={dr.image_url} alt="" /> : <div className="adm-mini-av sq">🌙</div>}
                <div className="adm-mini-body"><div className="adm-mini-name">{dr.title || 'Untitled'}</div><div className="adm-mini-sub">by @{dr.username} · {timeAgo(dr.created_at)}</div></div>
                <span className={'adm-badge ' + (dr.reported ? 'danger' : dr.is_public ? 'ok' : 'warn')}>{dr.reported ? 'Reported' : dr.is_public ? 'Public' : 'Private'}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="adm-card">
          <div className="adm-card-head"><h3>Pending Reports</h3><button className="adm-viewall" onClick={() => navigate('/admin/moderation')}>View all</button></div>
          <div className="adm-mini-list">
            {o.pendingReports.length === 0 ? <div className="adm-empty">Nothing pending 🎉</div> : o.pendingReports.map((r) => (
              <button key={r.id} className="adm-mini-row" onClick={() => navigate('/admin/moderation')}>
                <div className="adm-mini-av red">🚩</div>
                <div className="adm-mini-body"><div className="adm-mini-name">{r.reason || 'Reported content'}</div><div className="adm-mini-sub">{r.kind} by @{r.reported_username} · {timeAgo(r.created_at)}</div></div>
                <span className="adm-badge danger">{r.kind}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Health row */}
      <div className="adm-grid-c3">
        <div className="adm-card span2">
          <div className="adm-card-head"><h3>AI Usage & Health</h3><span className="adm-card-sub">last 30 days</span></div>
          <div className="adm-ai-tiles">
            <div className="adm-ai-tile"><div className="adm-ai-lbl">Success Rate</div><div className="adm-ai-val ok">{ai.successRate}%</div><Spark values={dreamSpark} color="#34d399" width={110} /></div>
            <div className="adm-ai-tile"><div className="adm-ai-lbl">Generations</div><div className="adm-ai-val">{num(ai.generations)}</div><Spark values={signupSpark} color="#a78bfa" width={110} /></div>
            <div className="adm-ai-tile"><div className="adm-ai-lbl">Videos</div><div className="adm-ai-val">{num(ai.videos)}</div></div>
            <div className="adm-ai-tile"><div className="adm-ai-lbl">Paid Spends</div><div className="adm-ai-val">{num(ai.paid)}</div></div>
            <div className="adm-ai-tile"><div className="adm-ai-lbl">Failures (refunded)</div><div className={'adm-ai-val ' + (ai.failures > 0 ? 'bad' : 'ok')}>{num(ai.failures)}</div></div>
          </div>
          <div className="adm-ai-foot">Models in use: <b>Groq Llama-3.3-70B</b> · <b>Llama-4 Scout (vision)</b> · <b>Gemini embeddings</b></div>
        </div>

        <div className="adm-card">
          <div className="adm-card-head"><h3>System Information</h3></div>
          <div className="adm-syslist">
            <div className="adm-sysrow"><span>API Status</span><span className="adm-ok">● Healthy</span></div>
            <div className="adm-sysrow"><span>Database</span><span className={sys.dbLatencyMs < 300 ? 'adm-ok' : 'adm-warnc'}>● {sys.dbLatencyMs}ms</span></div>
            <div className="adm-sysrow"><span>Uptime</span><span>{Math.floor(sys.uptimeSec / 3600)}h {Math.floor((sys.uptimeSec % 3600) / 60)}m</span></div>
            <div className="adm-sysrow"><span>Memory</span><span>{sys.memMB} MB</span></div>
            <div className="adm-sysrow"><span>Node</span><span>{sys.node} · {sys.nodeEnv}</span></div>
            <div className="adm-sysrow"><span>Open bugs</span><span>{num(t.openBugs)}</span></div>
            <div className="adm-sysrow"><span>App rating</span><span>{t.ratings.count ? `★ ${Number(t.ratings.average).toFixed(1)} (${t.ratings.count})` : '—'}</span></div>
            <div className="adm-sysrow"><span>Banned users</span><span>{num(t.banned)}</span></div>
          </div>
          <button className="adm-btn adm-btn-primary adm-btn-block" style={{ marginTop: 14 }} onClick={() => navigate('/admin/analytics')}>View Detailed Analytics</button>
        </div>
      </div>
    </AdminShell>
  );
}
