import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { smartBack } from '../utils/smartBack';
import { api } from '../lib/api';
import { useAuth } from '../auth.jsx';
import { promptJoin } from '../utils/joinPrompt';
import DreamCalendar from '../components/DreamCalendar.jsx';
import { fallbackAvatar } from '../utils/avatar';

// Written as a code point so the source file stays plain ASCII.
const FIRE = String.fromCodePoint(0x1F525);

const COVERS = [
  ['#3b1d8a', '#7c3aed', '#1a0830'], ['#7a1540', '#db2777', '#2a0a20'],
  ['#0a3a52', '#0891b2', '#08121c'], ['#4338ca', '#6d28d9', '#0e0a24'], ['#6b1a4a', '#a21caf', '#1a0820'],
];
const coverFor = (name = '') => { let h = 0; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0; return COVERS[Math.abs(h) % COVERS.length]; };

export default function UserProfile() {
  const { username } = useParams();
  const navigate = useNavigate();
  const { user: me } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [following, setFollowing] = useState(false);
  const [targetId, setTargetId] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError(false);
    try {
      const d = await api.profile(username);
      setData(d);
      // Follow status is per-viewer + authed — skip it for logged-out guests.
      if (me) {
        const fs = await api.followStatus(username).catch(() => null);
        if (fs) { setFollowing(!!fs.following); setTargetId(fs.userId); }
      }
    } catch { setError(true); }
    finally { setLoading(false); }
  }, [username, me]);

  useEffect(() => { load(); }, [load]);

  // If this is actually me, send to the real profile page.
  useEffect(() => { if (me?.username && username === me.username) navigate('/profile', { replace: true }); }, [me, username, navigate]);

  const toggleFollow = async () => {
    if (!me) { promptJoin('follow dreamers'); return; }
    if (!targetId) return;
    setBusy(true);
    const next = !following;
    setFollowing(next);
    setData((p) => p && { ...p, user: { ...p.user, followers: (p.user.followers || 0) + (next ? 1 : -1) } });
    try { const r = await api.toggleFollow(targetId); setFollowing(!!r.following); }
    catch { setFollowing(!next); }
    finally { setBusy(false); }
  };

  if (loading) return <div className="state"><div className="spinner" /><div>Loading profile…</div></div>;
  if (error || !data) return <div className="state"><div style={{ fontSize: 34 }}>🫥</div><div>Couldn’t load this profile.</div><button className="btn" onClick={load}>Retry</button></div>;

  const u = data.user;
  const streak = Number(u?.dream_streak) || 0;
  const dreams = data.dreams || [];
  const totalLikes = dreams.reduce((s, d) => s + (d.like_count || 0), 0);
  const cover = coverFor(u.username);
  const avatar = u.avatar_url || fallbackAvatar(u.username);

  return (
    <div className="profile">
      <div className="editp-head" style={{ maxWidth: 640, margin: '0 auto' }}>
        <button className="ep-back" onClick={() => smartBack(navigate, '/')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 20 }}>@{u.username}</h1>
        <span style={{ width: 38 }} />
      </div>

      <div className="pf-cover" style={{ background: `linear-gradient(135deg, ${cover[0]}, ${cover[1]}, ${cover[2]})` }} />

      <div className="pf-avatar-wrap">
        <div className="pf-avatar-ring"><div className="pf-avatar-inner"><img src={avatar} alt={u.username} /></div></div>
      </div>

      <h1 className="pf-name">{u.full_name || u.username}</h1>
      <div className="pf-handle">@{u.username}</div>
      {u.bio ? <div className="pf-zodiac" style={{ maxWidth: 440, margin: '10px auto 0' }}>{u.bio}</div> : null}

      <div className="pf-follow">
        <button className="pf-follow-item" onClick={() => navigate(`/u/${u.username}/followers`)}><b>{(u.followers ?? 0).toLocaleString()}</b> {(u.followers ?? 0) === 1 ? 'Follower' : 'Followers'}</button>
        <span className="pf-follow-dot" />
        <button className="pf-follow-item" onClick={() => navigate(`/u/${u.username}/following`)}><b>{(u.following ?? 0).toLocaleString()}</b> Following</button>
      </div>

      <div className="pf-stats">
        <div className="pf-stat"><div className="pf-stat-val">{u.dreamCount ?? dreams.length}</div><div className="pf-stat-lbl">DREAMS</div></div>
        <div className="pf-stat-div" />
        <div className="pf-stat"><div className="pf-stat-val">{totalLikes.toLocaleString()}</div><div className="pf-stat-lbl">LIKES</div></div>
        <div className="pf-stat-div" />
        {/* Same three stats as your own profile — mirrors UserProfileScreen. */}
        <div className="pf-stat">
          <div className={'pf-stat-val' + (streak > 0 ? ' streak' : '')}>
            {streak > 0 ? streak + ' ' + FIRE : '0'}
          </div>
          <div className="pf-stat-lbl">DAY STREAK</div>
        </div>
      </div>

      <div className="pf-actions">
        <button className={'btn pf-edit ' + (following ? '' : 'btn-primary')} onClick={toggleFollow} disabled={busy}>
          {following ? '✓ Following' : '＋ Follow'}
        </button>
        <button className="btn" style={{ flex: 1 }} onClick={() => (me ? navigate(`/messages/${targetId || u.id}`, { state: { username: u.username, avatar: u.avatar_url } }) : promptJoin('message dreamers'))}>💬 Message</button>
      </div>

      <div className="pf-rule" />
      <div className="pf-section">
        <span className="pf-section-lbl">DREAMS</span>
        <span className="pf-section-count">{dreams.length} {dreams.length === 1 ? 'entry' : 'entries'}</span>
      </div>

      {dreams.length === 0 ? (
        <div className="pf-empty"><div className="pf-empty-ico">🌙</div><div className="pf-empty-txt">No public dreams yet</div></div>
      ) : (
        <DreamCalendar dreams={dreams} onOpenDream={(d) => navigate(`/dream/${d.id}`)} />
      )}
    </div>
  );
}
