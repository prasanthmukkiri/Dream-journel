import React, { useEffect, useState } from 'react';
import { adminApi } from '../adminApi';
import AdminShell from '../AdminShell.jsx';
import { LineChart, Bars } from '../components/Charts.jsx';

export default function AdminAnalytics() {
  const [a, setA] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { adminApi.analytics().then(setA).catch(() => {}).finally(() => setLoading(false)); }, []);

  if (loading) return <AdminShell title="Analytics" back="/admin"><div className="adm-loading"><span className="adm-spin" /></div></AdminShell>;

  const signups = (a?.signups || []).map((r) => ({ x: r.day, y: Number(r.n) }));
  const dreams = (a?.dreamsDaily || []).map((r) => ({ x: r.day, y: Number(r.n) }));
  const ratings = (a?.ratingDistribution || []).map((r) => ({ label: `${r.rating}★`, value: Number(r.n) }));

  return (
    <AdminShell title="Analytics" subtitle="Growth & engagement" back="/admin">
      <div className="adm-grid-2">
        <div className="adm-card"><div className="adm-card-head"><h3>Daily signups</h3></div><LineChart data={signups} color="#a78bfa" /></div>
        <div className="adm-card"><div className="adm-card-head"><h3>Dreams posted</h3></div><LineChart data={dreams} color="#22d3ee" /></div>
      </div>
      <div className="adm-grid-2">
        <div className="adm-card"><div className="adm-card-head"><h3>App ratings</h3></div>{ratings.length ? <Bars items={ratings} color="#fbbf24" /> : <div className="adm-empty">No ratings yet.</div>}</div>
        <div className="adm-card">
          <div className="adm-card-head"><h3>Top dreams</h3></div>
          <div className="adm-mini-list">
            {(a?.topDreams || []).length === 0 ? <div className="adm-empty">No data.</div> : a.topDreams.map((d) => (
              <div className="adm-mini-row static" key={d.id}><div className="adm-mini-body"><div className="adm-mini-name">{d.title || 'Untitled'}</div><div className="adm-mini-sub">@{d.username}</div></div><span className="adm-gold">▲ {d.like_count || 0}</span></div>
            ))}
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
