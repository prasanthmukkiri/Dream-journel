import React, { useEffect, useState, useCallback } from 'react';
import { adminApi } from '../adminApi';
import AdminShell from '../AdminShell.jsx';
import { LineChart } from '../components/Charts.jsx';

const rupees = (cents) => `₹${Math.round((cents || 0) / 100).toLocaleString('en-IN')}`;
const num = (n) => Number(n || 0).toLocaleString();

export default function AdminPayments() {
  const [rev, setRev] = useState(null);
  const [wallets, setWallets] = useState([]);
  const [totals, setTotals] = useState({ totalCoins: 0, holders: 0 });
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2200); };

  const loadWallets = useCallback((p, term) => {
    adminApi.wallets(p, term).then((d) => { setWallets(d.wallets || []); setPage(p); setHasMore(!!d.hasMore); setTotals({ totalCoins: d.totalCoins, holders: d.holders }); }).catch(() => {});
  }, []);

  useEffect(() => {
    Promise.all([adminApi.revenue().catch(() => null), adminApi.wallets(1).catch(() => ({ wallets: [] }))])
      .then(([r, w]) => { setRev(r); setWallets(w.wallets || []); setHasMore(!!w.hasMore); setTotals({ totalCoins: w.totalCoins, holders: w.holders }); })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { const t = setTimeout(() => { if (q !== search) { setSearch(q); loadWallets(1, q); } }, 400); return () => clearTimeout(t); /* eslint-disable-next-line */ }, [q]);

  const adjust = async (u) => {
    const amount = window.prompt(`Adjust coins for @${u.username} (negative to deduct):`, '100'); if (amount === null) return;
    const reason = window.prompt('Reason (optional):') || '';
    try { const r = await adminApi.adjustCoins(u.id, parseInt(amount), reason); showToast(`@${u.username} balance now ${r.balance}`); loadWallets(page, search); } catch (e) { showToast(e.message || 'Failed'); }
  };

  const series = (rev?.byDay || []).map((d) => ({ x: d.day, y: Math.round(Number(d.cents) / 100) }));

  return (
    <AdminShell title="Payments" subtitle="Revenue, coin economy & wallets">
      {toast ? <div className="adm-toast">{toast}</div> : null}
      {loading ? <div className="adm-loading"><span className="adm-spin" /></div> : (
        <>
          <div className="adm-stats">
            <div className="adm-stat"><div className="adm-stat-ico gold">💰</div><div className="adm-stat-label">Total revenue</div><div className="adm-stat-value">{rupees(rev?.totalCents)}</div></div>
            <div className="adm-stat"><div className="adm-stat-ico green">📅</div><div className="adm-stat-label">This month</div><div className="adm-stat-value">{rupees(rev?.monthCents)}</div></div>
            <div className="adm-stat"><div className="adm-stat-ico cyan">🧾</div><div className="adm-stat-label">Purchases</div><div className="adm-stat-value">{num(rev?.purchases)}</div></div>
            <div className="adm-stat"><div className="adm-stat-ico blue">🙋</div><div className="adm-stat-label">Buyers</div><div className="adm-stat-value">{num(rev?.buyers)}</div></div>
            <div className="adm-stat"><div className="adm-stat-ico amber">🪙</div><div className="adm-stat-label">Coins sold</div><div className="adm-stat-value">{num(rev?.coinsSold)}</div></div>
            <div className="adm-stat"><div className="adm-stat-ico purple">🏦</div><div className="adm-stat-label">In circulation</div><div className="adm-stat-value">{num(totals.totalCoins)}</div></div>
          </div>

          <div className="adm-card">
            <div className="adm-card-head"><h3>Revenue</h3><span className="adm-card-sub">daily (₹)</span></div>
            <LineChart data={series} color="#4ade80" height={200} />
          </div>

          {rev?.topBuyers?.length ? (
            <div className="adm-card">
              <div className="adm-card-head"><h3>Top buyers</h3></div>
              <div className="adm-mini-list">
                {rev.topBuyers.map((b, i) => (
                  <div className="adm-mini-row static" key={i}><div className="adm-mini-av">{(b.username || '?')[0].toUpperCase()}</div><div className="adm-mini-body"><div className="adm-mini-name">@{b.username}</div><div className="adm-mini-sub">{num(b.coins)} coins</div></div><span className="adm-gold">{rupees(b.spentCents)}</span></div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="adm-card">
            <div className="adm-card-head"><h3>Wallets</h3><span className="adm-card-sub">{num(totals.holders)} holders</span></div>
            <input className="adm-input" placeholder="Search wallets by username or email…" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead><tr><th>User</th><th>Email</th><th className="num">Balance</th><th></th></tr></thead>
                <tbody>
                  {wallets.length === 0 ? <tr><td colSpan={4} className="adm-empty">No wallets.</td></tr> : wallets.map((u) => (
                    <tr key={u.id}>
                      <td>@{u.username}</td>
                      <td className="adm-dim">{u.email || '—'}</td>
                      <td className="num adm-gold">{num(u.balance)}</td>
                      <td><button className="adm-btn adm-btn-sm" onClick={() => adjust(u)}>Adjust</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="adm-pager">
              <button className="adm-btn" disabled={page <= 1} onClick={() => loadWallets(page - 1, search)}>← Prev</button>
              <span className="adm-dim">Page {page}</span>
              <button className="adm-btn" disabled={!hasMore} onClick={() => loadWallets(page + 1, search)}>Next →</button>
            </div>
          </div>
        </>
      )}
    </AdminShell>
  );
}
