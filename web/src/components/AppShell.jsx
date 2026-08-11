import React, { useEffect, useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { api } from '../lib/api';
import { onSocket } from '../lib/socket';
import { Home, Sparkles, MessageCircle, Bell, Globe2, Bookmark, User, Coins, Plus, Settings, Headphones } from 'lucide-react';

const NAV = [
  { to: '/', label: 'Feed', icon: Home, end: true },
  { to: '/matches', label: 'Dream Matches', icon: Sparkles },
  { to: '/messages', label: 'Messages', icon: MessageCircle },
  { to: '/notifications', label: 'Notifications', icon: Bell, badge: true },
  { to: '/map', label: 'Dream World', icon: Globe2 },
  { to: '/saved', label: 'Saved', icon: Bookmark },
  { to: '/profile', label: 'Profile', icon: User },
];

// Bottom tab bar / mobile top bar show only on these top-level routes;
// sub-pages get their own back button instead.
const TAB_ROUTES = ['/', '/matches', '/messages', '/notifications', '/map', '/profile'];

export default function AppShell({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const showTabs = TAB_ROUTES.includes(location.pathname);
  const [unread, setUnread] = useState(0);
  const [coins, setCoins] = useState(null);

  // Guest = logged-out visitor browsing the public feed/dreams/profiles. Any
  // authed destination routes them to sign-in instead of navigating.
  const guest = !user;
  // Guests navigate freely — members-only routes render a "Join Hallune" gate
  // (handled in <Protected>) rather than redirecting to the login page.

  // Keep the notification badge live: poll + socket + reset when viewing them.
  // Guests have no notifications/wallet — skip these authed polls entirely.
  useEffect(() => {
    if (!user?.id) return undefined;
    let alive = true;
    const fetchUnread = () => api.unreadCount().then((r) => { if (alive) setUnread(r.count || 0); }).catch(() => {});
    fetchUnread();
    const id = setInterval(fetchUnread, 30000);
    const off = onSocket('notif:new', () => setUnread((n) => n + 1));
    return () => { alive = false; clearInterval(id); off(); };
  }, [user?.id]);

  useEffect(() => { if (location.pathname === '/notifications') setUnread(0); }, [location.pathname]);

  // Coin balance shown on every page. Live via poll + an 'echo:coins' event
  // dispatched after a purchase or an AI-generation spend.
  useEffect(() => {
    if (!user?.id) return undefined;
    let alive = true;
    const fetchWallet = () => api.wallet().then((w) => { if (alive) setCoins(w.balance); }).catch(() => {});
    fetchWallet();
    const id = setInterval(fetchWallet, 45000);
    const onCoins = (e) => { if (typeof e.detail === 'number') setCoins(e.detail); else fetchWallet(); };
    window.addEventListener('echo:coins', onCoins);
    return () => { alive = false; clearInterval(id); window.removeEventListener('echo:coins', onCoins); };
  }, [user?.id]);
  // Reflect spends when returning from the composer.
  useEffect(() => { if (user?.id) api.wallet().then((w) => setCoins(w.balance)).catch(() => {}); }, [location.pathname, user?.id]);

  const badge = (show) => (show && unread > 0 ? <span className="nav-badge">{unread > 9 ? '9+' : unread}</span> : null);

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sidebar-brand"><span className="brand-word">Hallune</span></div>
        <nav className="sidebar-nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}>
              <span className="nav-ico"><n.icon size={17} strokeWidth={2.2} /></span>
              <span>{n.label}</span>
              {badge(n.badge)}
            </NavLink>
          ))}
        </nav>
        {guest ? (
          <div className="sidebar-foot">
            <div className="guest-cta">
              <div className="guest-cta-title">Join Hallune</div>
              <div className="guest-cta-sub">Record your dreams, watch them come to life, and find people who dream like you.</div>
              <button className="btn btn-primary create-btn" onClick={() => navigate('/register')}>Create account</button>
              <button className="btn" onClick={() => navigate('/login')} style={{ width: '100%', marginTop: 8 }}>Log in</button>
            </div>
          </div>
        ) : (
          <>
            <button className="coins-pill" onClick={() => navigate('/coins')} title="Your coins">
              <span className="coins-pill-ico"><Coins size={15} strokeWidth={2.2} /></span>
              <span className="coins-pill-val">{coins == null ? '—' : coins.toLocaleString()}</span>
              <span className="coins-pill-add"><Plus size={13} strokeWidth={2.6} /></span>
            </button>
            <button className="btn btn-primary create-btn" onClick={() => navigate('/create')}><Plus size={15} strokeWidth={2.6} style={{ marginRight: 6, verticalAlign: -2 }} />New Dream</button>
            <div className="sidebar-foot">
              <NavLink to="/settings" className={({ isActive }) => 'nav-item sf-settings' + (isActive ? ' active' : '')}>
                <span className="nav-ico"><Settings size={17} strokeWidth={2.2} /></span>
                <span>Settings</span>
              </NavLink>
              <div className="sf-user">
                <div className="sf-avatar">{(user?.username || '?')[0].toUpperCase()}</div>
                <div className="sf-meta">
                  <div className="sf-name">{user?.full_name || user?.username || 'Dreamer'}</div>
                  <div className="sf-handle">@{user?.username || 'you'}</div>
                </div>
              </div>
              <button className="btn logout" onClick={() => { logout(); navigate('/login', { replace: true }); }}>Log out</button>
            </div>
          </>
        )}
      </aside>

      <main className="main">
        {/* Mobile top bar (app-style) — brand + notification bell, only on top-level routes */}
        {showTabs ? (
          <header className="topbar">
            <span className="brand-word" style={{ fontSize: 20 }}>Hallune</span>
            <div className="topbar-right">
              {guest ? (
                <button className="btn btn-primary" style={{ padding: '7px 16px' }} onClick={() => navigate('/login')}>Log in</button>
              ) : (
                <>
                  <button className="topbar-bell" onClick={() => navigate('/settings')} aria-label="Settings"><Settings size={18} strokeWidth={2.1} /></button>
                  <button className="topbar-bell" onClick={() => navigate('/notifications')} aria-label="Notifications">
                    <Bell size={18} strokeWidth={2.1} />{unread > 0 ? <span className="topbar-bell-badge">{unread > 9 ? '9+' : unread}</span> : null}
                  </button>
                </>
              )}
            </div>
          </header>
        ) : null}
        <div className={'main-inner' + (showTabs ? ' has-tabs' : '')}>{children}</div>
      </main>

      {/* Mobile bottom tab bar (app-style) — only on top-level routes */}
      {showTabs ? (
        <nav className="tabbar">
          <NavLink to="/" end className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}><span className="tab-ico"><Home size={20} strokeWidth={2.1} /></span><span>Feed</span></NavLink>
          <NavLink to="/map" className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}><span className="tab-ico"><Globe2 size={20} strokeWidth={2.1} /></span><span>Map</span></NavLink>
          <button className="tab tab-fab" onClick={() => navigate('/create')}><span className="tab-fab-ico"><Plus size={22} strokeWidth={2.6} /></span></button>
          <NavLink to="/messages" className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}><span className="tab-ico"><MessageCircle size={20} strokeWidth={2.1} /></span><span>Messages</span></NavLink>
          <NavLink to="/profile" className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}><span className="tab-ico"><User size={20} strokeWidth={2.1} /></span><span>Profile</span></NavLink>
        </nav>
      ) : null}

      {/* Floating support launcher — signed-in only, everywhere except chats/map (input overlap) */}
      {!guest && !/^\/(support|messages\/|map|admin)/.test(location.pathname) ? (
        <button className="sup-fab" title="Customer support" onClick={() => navigate('/support')}><Headphones size={20} strokeWidth={2.2} /></button>
      ) : null}
    </div>
  );
}
