import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { smartBack } from '../utils/smartBack';
import { api } from '../lib/api';
import { timeAgo } from '../components/JournalCard.jsx';
import SkeletonList from '../components/Skeleton.jsx';
import { fallbackAvatar } from '../utils/avatar';

// Type → emoji + accent (mirrors the mobile ICONS map).
const ICONS = {
  like: { ico: '❤️', bg: 'rgba(236,72,153,0.15)' },
  comment: { ico: '💬', bg: 'rgba(139,92,246,0.15)' },
  follow: { ico: '➕', bg: 'rgba(34,197,94,0.15)' },
  share: { ico: '↗️', bg: 'rgba(34,211,238,0.15)' },
  match: { ico: '✨', bg: 'rgba(245,158,11,0.15)' },
  match_request: { ico: '🔀', bg: 'rgba(168,85,247,0.18)' },
  match_accepted: { ico: '✨', bg: 'rgba(34,211,238,0.16)' },
  message_request: { ico: '✉️', bg: 'rgba(168,85,247,0.18)' },
  default: { ico: '🔔', bg: 'rgba(167,139,250,0.15)' },
};

export default function Notifications() {
  const navigate = useNavigate();
  const [notifs, setNotifs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // A failed request must not render as an empty state — telling someone their
  // own data does not exist is worse than admitting the request failed.
  const load = useCallback(() => {
    setLoading(true); setError(false);
    api.notifications()
      .then((d) => { setNotifs(d.notifications || []); api.markAllRead().catch(() => {}); })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const dest = (n) => {
    if (n.type === 'match' || n.type === 'match_request' || n.type === 'match_accepted') return () => navigate('/matches');
    if (n.dream_id) return () => navigate(`/dream/${n.dream_id}`);
    return null;
  };

  const accept = async (n) => {
    setNotifs((p) => p.filter((x) => x.id !== n.id));
    try { await api.acceptRequest(n.actor_id); navigate(`/messages/${n.actor_id}`, { state: { username: n.actor_username, avatar: n.actor_avatar } }); }
    catch { /* ignore */ }
  };
  const decline = async (n) => {
    setNotifs((p) => p.filter((x) => x.id !== n.id));
    try { await api.declineRequest(n.actor_id); } catch { /* ignore */ }
  };

  const unread = notifs.filter((n) => !n.read).length;

  return (
    <div className="notifs">
      <div className="editp-head">
        <button className="ep-back" onClick={() => smartBack(navigate, '/')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>Notifications</h1>
        {unread > 0 ? <span className="msg-badge">{unread}</span> : <span style={{ width: 38 }} />}
      </div>

      {loading ? (
        <SkeletonList count={6} label="Loading your notifications…" />
      ) : error ? (
        <div className="state"><div style={{ fontSize: 34 }}>😴</div><div>Couldn’t load your notifications.</div><button className="btn" onClick={load}>Retry</button></div>
      ) : notifs.length === 0 ? (
        <div className="state">
          <div style={{ fontSize: 44 }}>🔕</div>
          <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>All quiet</div>
          <div className="dim" style={{ fontSize: 13 }}>Likes, comments and follows will appear here.</div>
        </div>
      ) : (
        <div className="notif-list">
          {notifs.map((n) => {
            const cfg = ICONS[n.type] || ICONS.default;
            const isReq = n.type === 'message_request';
            const onClick = !isReq ? dest(n) : null;
            const avatar = n.actor_avatar || fallbackAvatar(n.actor_username || 'echo');
            return (
              <div key={n.id} className={'notif-row' + (!n.read ? ' unread' : '') + (onClick ? ' clickable' : '')} onClick={onClick || undefined}>
                <div className="notif-av-wrap">
                  <img className="notif-av" src={avatar} alt="" />
                  <span className="notif-type" style={{ background: cfg.bg }}>{cfg.ico}</span>
                </div>
                <div className="notif-body">
                  <div className="notif-msg">{n.message}</div>
                  <div className="notif-time">{timeAgo(n.created_at)}</div>
                  {isReq ? (
                    <div className="notif-req-btns" onClick={(e) => e.stopPropagation()}>
                      <button className="btn btn-primary req-accept" onClick={() => accept(n)}>Accept</button>
                      <button className="btn req-decline" onClick={() => decline(n)}>Decline</button>
                    </div>
                  ) : null}
                </div>
                {!isReq && n.dream_image ? <img className="notif-thumb" src={n.dream_image} alt="" /> : null}
                {!n.read && !isReq ? <span className="notif-dot" /> : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
