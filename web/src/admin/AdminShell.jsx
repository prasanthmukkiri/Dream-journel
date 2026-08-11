import React, { useEffect, useRef, useState } from 'react';
import { LayoutDashboard, TrendingUp, Users, Moon, Flag, Headphones, Ticket, CreditCard, Coins, Bell, Shield, ScrollText, Settings, Lock, BookOpen, Activity, Search as SearchIcon } from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAdmin } from './AdminAuth.jsx';
import { adminApi, ADMIN_BASE_URL } from './adminApi';
import { getAdminSocket, onAdminSocket } from './adminSocket';

const GROUPS = [
  { label: 'OVERVIEW', items: [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/admin/analytics', label: 'Analytics', icon: TrendingUp },
  ] },
  { label: 'MANAGEMENT', items: [
    { to: '/admin/users', label: 'Users', icon: Users },
    { to: '/admin/dreams', label: 'Dreams', icon: Moon },
    { to: '/admin/moderation', label: 'Moderation', icon: Flag, badge: 'reports' },
    { to: '/admin/support-inbox', label: 'Support Inbox', icon: Headphones, badge: 'support' },
    { to: '/admin/support', label: 'Bug Reports', icon: Ticket, badge: 'bugs' },
    { to: '/admin/knowledge-base', label: 'Knowledge Base', icon: BookOpen },
  ] },
  { label: 'REVENUE', items: [
    { to: '/admin/payments', label: 'Payments', icon: CreditCard, super: true },
    { to: '/admin/economy', label: 'Coin Economy', icon: Coins, super: true },
  ] },
  { label: 'COMMUNICATION', items: [
    { to: '/admin/notifications', label: 'Notifications', icon: Bell, super: true },
  ] },
  { label: 'SYSTEM', items: [
    { to: '/admin/staff', label: 'Admin Roles', icon: Shield },
    { to: '/admin/audit', label: 'Audit Log', icon: ScrollText },
    { to: '/admin/system', label: 'Services', icon: Activity, super: true },
    { to: '/admin/settings', label: 'App Config', icon: Settings, super: true },
    { to: '/admin/security', label: 'Security', icon: Lock },
  ] },
];

// Module-level cache so the badge/status survives page changes without refetching.
let shellCache = null;

// Support agents get a focused console: just the support surfaces.
const SUPPORT_GROUPS = [
  { label: 'CUSTOMER SUPPORT', items: [
    { to: '/admin/support-inbox', label: 'Support Inbox', icon: Headphones, badge: 'support' },
    { to: '/admin/support', label: 'Bug Reports', icon: Ticket, badge: 'bugs' },
  ] },
];

// Management gets a moderation-focused console: users (view + temp-ban),
// dreams, moderation, and the support surfaces. No dashboard/analytics/revenue/
// config/security-of-the-app — those are the superadmin's alone.
const MANAGER_PATHS = new Set([
  '/admin/users', '/admin/dreams', '/admin/moderation', '/admin/support-inbox', '/admin/support',
]);

export default function AdminShell({ title, subtitle, back, children }) {
  const { admin, isSuper, logout } = useAdmin();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState(shellCache?.counts || { reports: 0, bugs: 0, support: 0 });
  const [apiOk, setApiOk] = useState(shellCache?.apiOk ?? true);
  const [dbMs, setDbMs] = useState(shellCache?.dbMs ?? null);
  const [supportAlert, setSupportAlert] = useState(null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const searchRef = useRef(null);
  const timer = useRef(null);

  // Live badge counts + health (cached across admin pages)
  const isSupport = admin?.role === 'support';
  const isManager = admin?.role === 'manager';
  useEffect(() => {
    if (shellCache) return;
    const jobs = [
      // Overview is superadmin/admin only now; managers & support skip it.
      (isSupport || isManager) ? Promise.resolve(null) : adminApi.overview().catch(() => null),
      adminApi.supportThreads().catch(() => ({ threads: [] })),
    ];
    Promise.all(jobs).then(([o, st]) => {
      const support = (st.threads || []).reduce((s, t) => s + Number(t.unread || 0), 0);
      const c = { reports: o?.totals.pendingReports || 0, bugs: o?.totals.openBugs || 0, support };
      shellCache = { counts: c, apiOk: true, dbMs: o?.system.dbLatencyMs ?? null };
      setCounts(c); setDbMs(o?.system.dbLatencyMs ?? null);
    });
    fetch(`${ADMIN_BASE_URL}/health`).then((r) => setApiOk(r.ok)).catch(() => setApiOk(false));
  }, [isSupport, isManager]);

  // Live "new support request" popup — fires wherever an admin has the console
  // open (the socket joins the staff room, so support agents, managers AND
  // super-admins all get it). Click to jump into the inbox; auto-dismisses.
  useEffect(() => {
    getAdminSocket();
    const off = onAdminSocket('support:new', (d) => {
      // Only pop the accept prompt for users still WAITING for an agent — not on
      // every message once the chat is already accepted/being handled.
      if (!d?.waiting) return;
      setSupportAlert({ userId: d?.userId, username: d?.username, body: d?.message?.body || '', at: Date.now() });
    });
    return off;
  }, []);
  useEffect(() => {
    if (!supportAlert) return;
    const t = setTimeout(() => setSupportAlert(null), 15000);
    return () => clearTimeout(t);
  }, [supportAlert]);
  // Another console accepted this request → clear our popup (team hand-off).
  useEffect(() => {
    const off = onAdminSocket('support:claimed', (d) => {
      setSupportAlert((cur) => (cur && cur.userId === d?.userId ? null : cur));
    });
    return off;
  }, []);

  // Accept a live request: tell the user an agent has joined, then open the
  // conversation for this admin (jumps straight to that user's thread).
  const acceptSupport = async () => {
    const uid = supportAlert?.userId;
    setSupportAlert(null);
    if (uid) { try { await adminApi.acceptSupport(uid); } catch (_) { /* still open the inbox */ } }
    navigate('/admin/support-inbox', uid ? { state: { openUser: uid } } : undefined);
  };

  // "/" focuses global search
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === '/' && !/input|textarea/i.test(document.activeElement?.tagName || '')) {
        e.preventDefault(); searchRef.current?.focus();
      }
      if (e.key === 'Escape') { setResults(null); setQ(''); searchRef.current?.blur(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Debounced global search
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const term = q.trim();
    if (term.length < 2) { setResults(null); return; }
    setSearching(true);
    timer.current = setTimeout(() => {
      adminApi.globalSearch(term).then(setResults).catch(() => setResults(null)).finally(() => setSearching(false));
    }, 300);
    return () => clearTimeout(timer.current);
  }, [q]);

  const goUser = (u) => { setQ(''); setResults(null); navigate(`/admin/users?id=${u.id}`); };
  const goDream = (d) => { setQ(''); setResults(null); navigate(`/admin/dreams?id=${d.id}`); };
  const bellCount = counts.reports + counts.bugs;

  return (
    <div className={'adm' + (open ? ' nav-open' : '')}>
      <aside className="adm-side">
        <div className="adm-brand"><span className="adm-logo">◎</span><div><div className="adm-brand-name">Hallune</div><div className="adm-brand-sub">Admin Panel</div></div></div>
        <nav className="adm-nav">
          {/* One continuous list — section headings removed for a denser, faster scan.
              Role decides which items appear: superadmin = all, manager = the
              moderation set, support = the two support surfaces. */}
          {(isSupport ? SUPPORT_GROUPS : GROUPS)
            .flatMap((g) => g.items)
            .filter((n) => (isManager ? MANAGER_PATHS.has(n.to) : (!n.super || isSuper)))
            .map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setOpen(false)} className={({ isActive }) => 'adm-navitem' + (isActive ? ' active' : '')}>
                <span className="adm-navico"><n.icon size={16} strokeWidth={2.1} /></span><span>{n.label}</span>
                {n.badge && counts[n.badge] > 0 ? <span className="adm-navbadge">{counts[n.badge]}</span> : null}
              </NavLink>
            ))}
        </nav>
        <div className="adm-side-foot">
          <div className="adm-status">
            <div className="adm-status-title">App Status</div>
            <div className="adm-status-row"><span className={'adm-dot ' + (apiOk ? 'ok' : 'bad')} /> API {apiOk ? 'operational' : 'down'}</div>
            <div className="adm-status-row"><span className={'adm-dot ' + (dbMs != null && dbMs < 400 ? 'ok' : dbMs == null ? 'warn' : 'bad')} /> Database {dbMs != null ? `${dbMs}ms` : '—'}</div>
          </div>
          <button className="adm-btn adm-logout" onClick={() => { logout(); navigate('/login', { replace: true }); }}>Sign out</button>
        </div>
      </aside>

      <div className="adm-main">
        <header className="adm-top">
          <button className="adm-burger" onClick={() => setOpen((v) => !v)}>☰</button>
          {back ? <button className="adm-back" title="Back" onClick={() => (typeof back === 'string' ? navigate(back) : navigate(-1))}>‹</button> : null}
          <div className="adm-top-title"><h1>{title}</h1>{subtitle ? <p>{subtitle}</p> : null}</div>

          {isSupport ? null : <div className="adm-search-wrap">
            <span className="adm-search-ico"><SearchIcon size={14} strokeWidth={2.2} /></span>
            <input ref={searchRef} className="adm-search" placeholder="Search users, dreams…" value={q} onChange={(e) => setQ(e.target.value)} />
            <kbd className="adm-kbd">/</kbd>
            {results ? (
              <>
                <div className="adm-search-scrim" onClick={() => { setResults(null); setQ(''); }} />
                <div className="adm-search-drop">
                  {searching ? <div className="adm-empty"><span className="adm-spin" /></div> : (
                    <>
                      {results.users?.length ? <div className="adm-drop-label">USERS</div> : null}
                      {(results.users || []).map((u) => (
                        <button key={u.id} className="adm-drop-row" onClick={() => goUser(u)}>
                          {u.avatar_url ? <img className="adm-mini-av img" src={u.avatar_url} alt="" /> : <div className="adm-mini-av">{(u.username || '?')[0].toUpperCase()}</div>}
                          <div className="adm-mini-body"><div className="adm-mini-name">{u.full_name || u.username}</div><div className="adm-mini-sub">@{u.username} · {u.email}</div></div>
                          <span className={'adm-badge ' + (u.account_status === 'active' ? 'ok' : 'danger')}>{u.account_status}</span>
                        </button>
                      ))}
                      {results.dreams?.length ? <div className="adm-drop-label">DREAMS</div> : null}
                      {(results.dreams || []).map((dr) => (
                        <button key={dr.id} className="adm-drop-row" onClick={() => goDream(dr)}>
                          <div className="adm-mini-av sq">🌙</div>
                          <div className="adm-mini-body"><div className="adm-mini-name">{dr.title || 'Untitled'}</div><div className="adm-mini-sub">by @{dr.username}</div></div>
                          <span className={'adm-badge ' + (dr.is_public ? 'ok' : 'warn')}>{dr.is_public ? 'public' : 'private'}</span>
                        </button>
                      ))}
                      {!results.users?.length && !results.dreams?.length ? <div className="adm-empty">No matches for “{q.trim()}”.</div> : null}
                    </>
                  )}
                </div>
              </>
            ) : null}
          </div>}

          {isSupport ? null : <button className="adm-bell" title="Pending reports & bugs" onClick={() => navigate('/admin/moderation')}>
            <Bell size={17} strokeWidth={2.1} />{bellCount > 0 ? <span className="adm-bell-badge">{bellCount > 99 ? '99+' : bellCount}</span> : null}
          </button>}

          <div className="adm-me">
            <div className="adm-me-av">{(admin?.full_name || admin?.username || 'A')[0].toUpperCase()}</div>
            <div className="adm-me-meta">
              <div className="adm-me-name">{admin?.full_name || admin?.username || 'Admin'}</div>
              <div className="adm-me-role">{admin?.role === 'superadmin' ? 'Super Admin' : (admin?.role || 'Admin')}</div>
            </div>
          </div>
        </header>
        <div className="adm-body">{children}</div>
      </div>

      {open ? <div className="adm-scrim" onClick={() => setOpen(false)} /> : null}

      {supportAlert ? (
        <div className="adm-support-pop" role="alert">
          <span className="adm-support-pop-ico">🎧</span>
          <div className="adm-support-pop-body">
            <div className="adm-support-pop-title">New support request{supportAlert.username ? ` · @${supportAlert.username}` : ''}</div>
            {supportAlert.body ? <div className="adm-support-pop-msg">{supportAlert.body}</div> : null}
            <div className="adm-support-pop-actions">
              <button className="adm-support-pop-open" onClick={acceptSupport}>Accept &amp; reply →</button>
              <button className="adm-support-pop-dismiss" onClick={() => setSupportAlert(null)}>Dismiss</button>
            </div>
          </div>
          <button className="adm-support-pop-x" onClick={() => setSupportAlert(null)} aria-label="Dismiss">✕</button>
        </div>
      ) : null}
    </div>
  );
}
