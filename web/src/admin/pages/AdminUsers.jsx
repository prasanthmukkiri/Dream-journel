import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { adminApi } from '../adminApi';
import { useAdmin } from '../AdminAuth.jsx';
import AdminShell from '../AdminShell.jsx';
import { timeAgo } from '../../components/JournalCard.jsx';

export default function AdminUsers() {
  const { admin, isSuper } = useAdmin();
  // superadmin/admin can edit credentials, AI limits & permanent-ban; a manager
  // may only view users and issue temporary bans.
  const isAdminTier = admin?.role === 'superadmin' || admin?.role === 'admin';
  const [params] = useSearchParams();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [users, setUsers] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState(null);      // { user, recentDreams, counts }
  const [wallet, setWallet] = useState(null); // selected user's balance
  const [action, setAction] = useState(null); // 'ban'|'coins'|'creds'|'ai'|'delete'|null
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2400); };

  const load = useCallback((p = 1, term = '') => {
    setLoading(true);
    adminApi.users(p, term).then((d) => { setUsers(d.users || []); setPage(p); setHasMore(!!d.hasMore); }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(1, ''); }, [load]);
  useEffect(() => { const id = params.get('id'); if (id) openUser(id); /* eslint-disable-next-line */ }, []);
  useEffect(() => {
    const t = setTimeout(() => { if (q !== search) { setSearch(q); load(1, q); } }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line
  }, [q]);

  const openUser = async (id) => {
    try {
      const d = await adminApi.user(id);
      setSel(d); setWallet(null);
      if (isSuper) adminApi.userWallet(id).then((w) => setWallet(w.balance ?? w.wallet ?? null)).catch(() => {});
    } catch { showToast('Could not load user'); }
  };
  const refresh = () => { if (sel) openUser(sel.user.id); load(page, search); };

  const openAction = (kind) => {
    const u = sel.user;
    if (kind === 'ban') setForm({ type: 'temp', days: 7, reason: '' });
    if (kind === 'coins') setForm({ amount: 100, reason: '' });
    if (kind === 'creds') setForm({ username: u.username || '', email: u.email || '', password: '' });
    if (kind === 'ai') setForm({ limit: 3 });
    setAction(kind);
  };

  const runAction = async () => {
    const u = sel.user;
    setBusy(true);
    try {
      if (action === 'ban') {
        await adminApi.banUser(u.id, form.type === 'perm' ? { type: 'perm', reason: form.reason } : { type: 'temp', days: Number(form.days) || 7, reason: form.reason });
        showToast('User banned');
      } else if (action === 'coins') {
        const r = await adminApi.adjustCoins(u.id, Number(form.amount), form.reason);
        setWallet(r.balance); showToast(`Balance now ${r.balance.toLocaleString()}`);
      } else if (action === 'creds') {
        const payload = {};
        if (form.username && form.username !== u.username) payload.username = form.username;
        if (form.email && form.email !== u.email) payload.email = form.email;
        if (form.password) payload.password = form.password;
        if (Object.keys(payload).length) { await adminApi.updateCredentials(u.id, payload); showToast('Credentials updated'); }
      } else if (action === 'ai') {
        await adminApi.setAiLimit(u.id, Number(form.limit)); showToast('AI limit updated');
      } else if (action === 'delete') {
        await adminApi.deleteUser(u.id); showToast('User deleted'); setSel(null); setAction(null); load(page, search); return;
      }
      setAction(null); refresh();
    } catch (e) { showToast(e.message || 'Failed'); }
    finally { setBusy(false); }
  };

  const unban = async () => { try { await adminApi.unbanUser(sel.user.id); showToast('User unbanned'); refresh(); } catch (e) { showToast(e.message); } };

  return (
    <AdminShell title="Users" subtitle="Manage every Hallune account">
      {toast ? <div className="adm-toast">{toast}</div> : null}
      <div className="adm-card">
        <input className="adm-input" placeholder="Search by username or email…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>User</th><th>Email</th><th>Status</th><th className="num">Dreams</th><th>Joined</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={5}><div className="adm-loading"><span className="adm-spin" /></div></td></tr>
              : users.length === 0 ? <tr><td colSpan={5} className="adm-empty">No users found.</td></tr>
              : users.map((u) => (
                <tr key={u.id} className="adm-trow" onClick={() => openUser(u.id)}>
                  <td><div className="adm-u">{u.avatar_url ? <img className="adm-mini-av img" src={u.avatar_url} alt="" /> : <div className="adm-mini-av">{(u.username || '?')[0].toUpperCase()}</div>}<div><div className="adm-mini-name">{u.full_name || u.username}</div><div className="adm-mini-sub">@{u.username}</div></div></div></td>
                  <td className="adm-dim">{u.email || '—'}</td>
                  <td><span className={'adm-badge ' + (u.account_status === 'active' ? 'ok' : 'danger')}>{u.account_status}</span></td>
                  <td className="num">{u.dream_count}</td>
                  <td className="adm-dim">{u.created_at ? timeAgo(u.created_at) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="adm-pager">
          <button className="adm-btn" disabled={page <= 1} onClick={() => load(page - 1, search)}>← Prev</button>
          <span className="adm-dim">Page {page}</span>
          <button className="adm-btn" disabled={!hasMore} onClick={() => load(page + 1, search)}>Next →</button>
        </div>
      </div>

      {/* User detail */}
      {sel ? (
        <div className="adm-modal" onClick={() => { setSel(null); setAction(null); }}>
          <div className="adm-dialog wide" onClick={(e) => e.stopPropagation()}>
            <div className="adm-dialog-head">
              <div className="adm-u">
                {sel.user.avatar_url ? <img className="adm-mini-av img lg" src={sel.user.avatar_url} alt="" /> : <div className="adm-mini-av lg">{(sel.user.username || '?')[0].toUpperCase()}</div>}
                <div><div className="adm-dialog-name">{sel.user.full_name || sel.user.username}</div><div className="adm-mini-sub">@{sel.user.username} · {sel.user.email}</div></div>
              </div>
              <button className="adm-x" onClick={() => { setSel(null); setAction(null); }}>✕</button>
            </div>

            <div className="adm-kv">
              <div><span>Status</span><b><span className={'adm-badge ' + (sel.user.account_status === 'active' ? 'ok' : 'danger')}>{sel.user.account_status}</span></b></div>
              <div><span>Dreams</span><b>{sel.counts?.dreams ?? 0}</b></div>
              <div><span>Followers</span><b>{sel.counts?.followers ?? 0}</b></div>
              <div><span>Reports against</span><b>{sel.counts?.reports_against ?? 0}</b></div>
              {isSuper ? <div><span>Wallet</span><b className="adm-gold">{wallet == null ? '…' : `${Number(wallet).toLocaleString()} 🪙`}</b></div> : null}
              {sel.user.banned_until ? <div><span>Banned until</span><b>{new Date(sel.user.banned_until).toLocaleDateString()}</b></div> : null}
            </div>

            {sel.recentDreams?.length ? (
              <div className="adm-sub-section">
                <div className="adm-sub-title">Recent dreams</div>
                {sel.recentDreams.slice(0, 5).map((d) => (
                  <div className="adm-mini-row static" key={d.id}><div className="adm-mini-body"><div className="adm-mini-name">{d.title || 'Untitled'}</div><div className="adm-mini-sub">{d.is_public ? 'public' : 'private'} · ▲{d.like_count || 0}</div></div><span className="adm-dim">{timeAgo(d.created_at)}</span></div>
                ))}
              </div>
            ) : null}

            {/* Inline action forms */}
            {action === 'ban' ? (
              <div className="adm-actform">
                <div className="adm-sub-title">Ban @{sel.user.username}</div>
                <div className="adm-seg">
                  <button className={form.type === 'temp' ? 'on' : ''} onClick={() => setForm({ ...form, type: 'temp' })}>Temporary</button>
                  {/* Permanent bans are superadmin/admin only — managers issue temporary bans. */}
                  {isAdminTier ? <button className={form.type === 'perm' ? 'on' : ''} onClick={() => setForm({ ...form, type: 'perm' })}>Permanent</button> : null}
                </div>
                {form.type === 'temp' ? (<><label className="adm-label">Days</label><input className="adm-input" type="number" min="1" value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value })} /></>) : null}
                <label className="adm-label">Reason (shown to the user)</label>
                <input className="adm-input" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Policy violation…" />
              </div>
            ) : action === 'coins' ? (
              <div className="adm-actform">
                <div className="adm-sub-title">Adjust coins {wallet != null ? `(current: ${Number(wallet).toLocaleString()})` : ''}</div>
                <label className="adm-label">Amount (negative to deduct)</label>
                <input className="adm-input" type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
                <label className="adm-label">Reason (audit log)</label>
                <input className="adm-input" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Compensation, promo…" />
              </div>
            ) : action === 'creds' ? (
              <div className="adm-actform">
                <div className="adm-sub-title">Edit credentials</div>
                <label className="adm-label">Username</label>
                <input className="adm-input" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })} />
                <label className="adm-label">Email</label>
                <input className="adm-input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                <label className="adm-label">New password (blank = keep)</label>
                <input className="adm-input" type="text" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="••••••••" />
              </div>
            ) : action === 'ai' ? (
              <div className="adm-actform">
                <div className="adm-sub-title">Daily free AI image limit</div>
                <input className="adm-input" type="number" min="0" value={form.limit} onChange={(e) => setForm({ ...form, limit: e.target.value })} />
              </div>
            ) : action === 'delete' ? (
              <div className="adm-actform danger">
                <div className="adm-sub-title">⚠️ Delete @{sel.user.username} permanently?</div>
                <p className="adm-dim" style={{ fontSize: 13 }}>All their dreams, messages, coins and data will be removed. This cannot be undone.</p>
              </div>
            ) : null}

            <div className="adm-actions">
              {action ? (
                <>
                  <button className={'adm-btn ' + (action === 'delete' ? 'adm-btn-danger' : 'adm-btn-primary')} disabled={busy} onClick={runAction}>{busy ? <span className="adm-spin" /> : action === 'delete' ? 'Delete forever' : 'Confirm'}</button>
                  <button className="adm-btn" onClick={() => setAction(null)}>Cancel</button>
                </>
              ) : (
                <>
                  {sel.user.account_status === 'active'
                    ? <button className="adm-btn adm-btn-warn" onClick={() => openAction('ban')}>🚫 Ban</button>
                    : <button className="adm-btn adm-btn-ok" onClick={unban}>✓ Unban</button>}
                  {isAdminTier ? <button className="adm-btn" onClick={() => openAction('ai')}>🤖 AI limit</button> : null}
                  {isAdminTier ? <button className="adm-btn" onClick={() => openAction('creds')}>🔑 Credentials</button> : null}
                  {isSuper ? <button className="adm-btn adm-btn-gold" onClick={() => openAction('coins')}>🪙 Coins</button> : null}
                  {isSuper ? <button className="adm-btn adm-btn-danger" onClick={() => openAction('delete')}>🗑 Delete</button> : null}
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
}
