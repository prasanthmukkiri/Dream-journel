import React, { useEffect, useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { api } from '../lib/api';
import { onSocket } from '../lib/socket';

const NAV = [
  { to: '/', label: 'Feed', icon: '🏠', end: true },
  { to: '/matches', label: 'Dream Matches', icon: '✨' },
  { to: '/messages', label: 'Messages', icon: '💬' },
  { to: '/notifications', label: 'Notifications', icon: '🔔', badge: true },
  { to: '/map', label: 'Dream World', icon: '🌍' },
  { to: '/saved', label: 'Saved', icon: '🔖' },
  { to: '/profile', label: 'Profile', icon: '👤' },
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

  // Keep the notification badge live: poll + socket + reset when viewing them.
  useEffect(() => {
    let alive = true;
    const fetchUnread = () => api.unreadCount().then((r) => { if (alive) setUnread(r.count || 0); }).catch(() => {});
    fetchUnread();
    const id = setInterval(fetchUnread, 30000);
    const off = onSocket('notif:new', () => setUnread((n) => n + 1));
    return () => { alive = false; clearInterval(id); off(); };
  }, []);

  useEffect(() => { if (location.pathname === '/notifications') setUnread(0); }, [location.pathname]);

  // Coin balance shown on every page. Live via poll + an 'echo:coins' event
  // dispatched after a purchase or an AI-generation spend.
  useEffect(() => {
    let alive = true;
    const fetchWallet = () => api.wallet().then((w) => { if (alive) setCoins(w.balance); }).catch(() => {});
    fetchWallet();
    const id = setInterval(fetchWallet, 45000);
    const onCoins = (e) => { if (typeof e.detail === 'number') setCoins(e.detail); else fetchWallet(); };
    window.addEventListener('echo:coins', onCoins);
    return () => { alive = false; clearInterval(id); window.removeEventListener('echo:coins', onCoins); };
  }, []);
  // Reflect spends when returning from the composer.
  useEffect(() => { api.wallet().then((w) => setCoins(w.balance)).catch(() => {}); }, [location.pathname]);

  const badge = (show) => (show && unread > 0 ? <span className="nav-badge">{unread > 9 ? '9+' : unread}</span> : null);

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sidebar-brand"><span className="brand-word">ECHO</span></div>
        <nav className="sidebar-nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}>
              <span className="nav-ico">{n.icon}</span>
              <span>{n.label}</span>
              {badge(n.badge)}
            </NavLink>
          ))}
        </nav>
        <button className="coins-pill" onClick={() => navigate('/coins')} title="Your coins">
          <span className="coins-pill-ico">🪙</span>
          <span className="coins-pill-val">{coins == null ? '—' : coins.toLocaleString()}</span>
          <span className="coins-pill-add">＋</span>
        </button>
        <button className="btn btn-primary create-btn" onClick={() => navigate('/create')}>＋ New Dream</button>
        <div className="sidebar-foot">
          <NavLink to="/settings" className={({ isActive }) => 'nav-item sf-settings' + (isActive ? ' active' : '')}>
            <span className="nav-ico">⚙️</span>
            <span>Settings</span>
          </NavLink>
          <div className="sf-user">
            <div className="sf-avatar">{(user?.username || '?')[0].toUpperCase()}</div>
            <div className="sf-meta">
              <div className="sf-name">{user?.full_name || user?.username || 'Dreamer'}</div>
              <div className="sf-handle">@{user?.username || 'you'}</div>
            </div>
          </div>
          <button className="btn logout" onClick={() => { logout(); navigate('/login'); }}>Log out</button>
        </div>
      </aside>

      <main className="main">
        {/* Mobile top bar (app-style) — brand + notification bell, only on top-level routes */}
        {showTabs ? (
          <header className="topbar">
            <span className="brand-word" style={{ fontSize: 20 }}>ECHO</span>
            <div className="topbar-right">
              <button className="topbar-bell" onClick={() => navigate('/settings')} aria-label="Settings">⚙️</button>
              <button className="topbar-bell" onClick={() => navigate('/notifications')} aria-label="Notifications">
                🔔{unread > 0 ? <span className="topbar-bell-badge">{unread > 9 ? '9+' : unread}</span> : null}
              </button>
            </div>
          </header>
        ) : null}
        <div className={'main-inner' + (showTabs ? ' has-tabs' : '')}>{children}</div>
      </main>

      {/* Mobile bottom tab bar (app-style) — only on top-level routes */}
      {showTabs ? (
        <nav className="tabbar">
          <NavLink to="/" end className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}><span className="tab-ico">🏠</span><span>Feed</span></NavLink>
          <NavLink to="/map" className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}><span className="tab-ico">🌍</span><span>Map</span></NavLink>
          <button className="tab tab-fab" onClick={() => navigate('/create')}><span className="tab-fab-ico">＋</span></button>
          <NavLink to="/messages" className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}><span className="tab-ico">💬</span><span>Messages</span></NavLink>
          <NavLink to="/profile" className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}><span className="tab-ico">👤</span><span>Profile</span></NavLink>
        </nav>
      ) : null}

      {/* Floating support launcher — everywhere except chats/map (input overlap) */}
      {!/^\/(support|messages\/|map|admin)/.test(location.pathname) ? (
        <button className="sup-fab" title="Customer support" onClick={() => navigate('/support')}>🎧</button>
      ) : null}
    </div>
  );
}
