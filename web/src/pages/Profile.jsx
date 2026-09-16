import React, { useEffect, useState, useCallback } from 'react';
import { Coins, Bookmark } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { readCache, writeCache } from '../utils/dataCache';
import { useAuth } from '../auth.jsx';
import JournalCard from '../components/JournalCard.jsx';
import { fallbackAvatar } from '../utils/avatar';

// Written as a code point so the source file stays plain ASCII.
const FIRE = String.fromCodePoint(0x1F525);

// Dominant mood → accent color for a month box's glow.
const moodColor = (d) => {
  const m = `${d.mood || ''}`.toLowerCase();
  if (['scary', 'nightmare', 'fear', 'anx', 'dark'].some((k) => m.includes(k))) return '#ec4899';
  if (['happy', 'euphoric', 'joy', 'excit', 'peace', 'lucid'].some((k) => m.includes(k))) return '#22d3ee';
  return '#8b5cf6';
};

// ── Constellation tile: months without images become a star-map — every dream
//    is a star, joined into that month's own constellation under a crescent moon.
const hashOf = (s = '') => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
// Fixed sky "slots" keep words apart from each other and the moon.
const WORD_SLOTS = [[16, 30], [42, 20], [22, 52], [62, 48], [28, 76], [60, 82]];
function Constellation({ dreams }) {
  const pts = dreams.slice(0, 10).map((d) => {
    const h = hashOf(d.id);
    return { x: 14 + (h % 72), y: 20 + ((h >> 7) % 62) };
  });
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ');

  // The month's dream symbols, ranked by frequency → up to 6 glowing sky-words.
  const freq = new Map();
  dreams.forEach((d) => {
    [...(d.symbols || []), ...(d.themes || [])].forEach((w) => {
      const k = String(w).toLowerCase().trim();
      if (k && k.length <= 14) freq.set(k, (freq.get(k) || 0) + 1);
    });
  });
  const words = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

  return (
    <div className="month-sky">
      <span className="month-moon" />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        {pts.length > 1 ? <path d={path} className="month-const-line" /> : null}
        {pts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={i % 3 === 0 ? 1.9 : 1.25} className="month-star" style={{ animationDelay: `${(i * 0.37) % 2.2}s` }} />
        ))}
      </svg>
      {/* the month's symbols drifting in the sky — bigger = dreamt more often */}
      {words.map(([w], i) => {
        const [sx, sy] = WORD_SLOTS[i % WORD_SLOTS.length];
        const h = hashOf(w);
        const x = sx + (h % 9) - 4, y = sy + ((h >> 5) % 7) - 3;
        const rot = ((h >> 9) % 13) - 6;
        return (
          <span key={w} className={'month-word w' + Math.min(i, 3)}
            style={{ left: `${x}%`, top: `${y}%`, transform: `rotate(${rot}deg)`, animationDelay: `${(i * 0.9) % 4}s` }}>
            {w}
          </span>
        );
      })}
    </div>
  );
}

// Deterministic cover gradient from username (mirrors mobile).
const COVERS = [
  ['#3b1d8a', '#7c3aed', '#1a0830'],
  ['#7a1540', '#db2777', '#2a0a20'],
  ['#0a3a52', '#0891b2', '#08121c'],
  ['#4338ca', '#6d28d9', '#0e0a24'],
  ['#6b1a4a', '#a21caf', '#1a0820'],
];
const coverFor = (name = '') => {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return COVERS[Math.abs(h) % COVERS.length];
};

const ZODIAC = [
  { sign: 'Capricorn', lo: 1222, hi: 9999, emoji: '♑' }, { sign: 'Aquarius', lo: 120, hi: 218, emoji: '♒' },
  { sign: 'Pisces', lo: 219, hi: 320, emoji: '♓' }, { sign: 'Aries', lo: 321, hi: 419, emoji: '♈' },
  { sign: 'Taurus', lo: 420, hi: 520, emoji: '♉' }, { sign: 'Gemini', lo: 521, hi: 620, emoji: '♊' },
  { sign: 'Cancer', lo: 621, hi: 722, emoji: '♋' }, { sign: 'Leo', lo: 723, hi: 822, emoji: '♌' },
  { sign: 'Virgo', lo: 823, hi: 922, emoji: '♍' }, { sign: 'Libra', lo: 923, hi: 1022, emoji: '♎' },
  { sign: 'Scorpio', lo: 1023, hi: 1121, emoji: '♏' }, { sign: 'Sagittarius', lo: 1122, hi: 1221, emoji: '♐' },
];
const getZodiac = (dob) => {
  if (!dob) return null;
  const d = new Date(dob);
  const md = (d.getMonth() + 1) * 100 + d.getDate();
  return ZODIAC.find((z) => md >= z.lo && md <= z.hi) || ZODIAC[0];
};

export default function Profile() {
  const navigate = useNavigate();
  const { setUser: setAuthUser } = useAuth();
  // Hydrate instantly from the last visit's snapshot so returning to the profile
  // is immediate (no spinner); load() then revalidates quietly in the background.
  const [user, setUser] = useState(() => readCache('profile:me')?.user || null);
  const [dreams, setDreams] = useState(() => readCache('profile:me')?.dreams || []);
  const [coins, setCoins] = useState(() => readCache('profile:me')?.coins ?? null);
  const [filter, setFilter] = useState('all'); // all | public | private
  const [openMonth, setOpenMonth] = useState(null); // 'YYYY-MM' → drill into that month
  const [loading, setLoading] = useState(() => !readCache('profile:me')?.user);
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    let u = readCache('profile:me')?.user || null;
    let ds = readCache('profile:me')?.dreams || [];
    try {
      const meRes = await api.me();
      u = meRes.user || {};
      try {
        const p = await api.profile(u.username);
        u = { ...u, followers: p.user?.followers, following: p.user?.following, dreamCount: p.user?.dreamCount, bio: p.user?.bio };
      } catch { /* profile enrichment is best-effort */ }
      setUser(u);
      if (setAuthUser) setAuthUser((prev) => ({ ...prev, ...u }));
    } catch { /* ignore */ }
    try { const d = await api.myDreams(); ds = d.dreams || []; setDreams(ds); } catch { /* ignore */ }
    setLoading(false);
    // Snapshot user + dreams now; fold in the coin balance when it lands.
    writeCache('profile:me', { user: u, dreams: ds, coins: readCache('profile:me')?.coins ?? null });
    api.wallet().then((r) => {
      const bal = r.balance ?? 0;
      setCoins(bal);
      writeCache('profile:me', { ...(readCache('profile:me') || {}), user: u, dreams: ds, coins: bal });
    }).catch(() => {});
  }, [setAuthUser]);

  useEffect(() => { load(); }, [load]);

  const handleDelete = useCallback(async (id) => {
    const prev = dreams;
    const next = prev.filter((d) => d.id !== id);
    setDreams(next); // optimistic
    writeCache('profile:me', { ...(readCache('profile:me') || {}), dreams: next });
    try { await api.deleteDream(id); }
    catch {
      setDreams(prev);
      writeCache('profile:me', { ...(readCache('profile:me') || {}), dreams: prev });
      setToast('Could not delete. Try again.'); setTimeout(() => setToast(''), 2500);
    }
  }, [dreams]);

  const openPost = (d) => navigate(`/dream/${d.id}`);
  const soon = (what) => { setToast(`${what} is coming to web soon.`); setTimeout(() => setToast(''), 2200); };

  const shareProfile = async () => {
    const url = `${window.location.origin}/u/${user?.username || ''}`;
    try { await navigator.clipboard.writeText(url); setToast('Profile link copied!'); }
    catch { setToast(url); }
    setTimeout(() => setToast(''), 2200);
  };

  if (loading || !user) {
    return <div className="state"><div className="spinner" /><div>Loading your profile…</div></div>;
  }

  const zodiac = getZodiac(user.dob);
  const totalLikes = dreams.reduce((sum, d) => sum + (d.like_count || 0), 0);
  const streak = Number(user?.dream_streak) || 0;
  const cover = coverFor(user.username || 'me');
  const pubCount = dreams.filter((d) => d.is_public).length;
  const shown = filter === 'all' ? dreams : dreams.filter((d) => (filter === 'public' ? d.is_public : !d.is_public));
  const avatar = user.avatar_url || fallbackAvatar(user.username);

  return (
    <div className="profile">
      {toast ? <div className="pf-toast">{toast}</div> : null}

      {/* Cover + floating actions */}
      <div className="pf-cover" style={{ background: `linear-gradient(135deg, ${cover[0]}, ${cover[1]}, ${cover[2]})` }}>
        {/* Mobile-only quick actions — on desktop the sidebar already provides
            coins, notifications & saved, so this row is hidden there (no dupes). */}
        <div className="pf-topbar">
          <button className="pf-coins" onClick={() => navigate('/coins')} title="Coins">
            <span className="pf-coin-ico"><Coins size={15} strokeWidth={2.2} /></span>{coins == null ? '—' : coins.toLocaleString()}
          </button>
          <button className="pf-icon" onClick={() => navigate('/saved')} title="Saved"><Bookmark size={17} strokeWidth={2.2} /></button>
        </div>
      </div>

      {/* Avatar */}
      <div className="pf-avatar-wrap">
        <div className="pf-avatar-ring">
          <div className="pf-avatar-inner"><img src={avatar} alt={user.username} /></div>
        </div>
      </div>

      {/* Identity */}
      <h1 className="pf-name">{user.full_name || user.username}</h1>
      <div className="pf-handle">@{user.username || 'you'}</div>
      {zodiac ? <div className="pf-zodiac">{zodiac.emoji} {zodiac.sign} · Hallune dreamer{user.country ? ` · ${user.country}` : ''}</div> : null}

      {/* Followers / following */}
      <div className="pf-follow">
        <button className="pf-follow-item" onClick={() => navigate(`/u/${user.username}/followers`)}>
          <b>{(user.followers ?? 0).toLocaleString()}</b> {(user.followers ?? 0) === 1 ? 'Follower' : 'Followers'}
        </button>
        <span className="pf-follow-dot" />
        <button className="pf-follow-item" onClick={() => navigate(`/u/${user.username}/following`)}>
          <b>{(user.following ?? 0).toLocaleString()}</b> Following
        </button>
      </div>

      {/* Stats */}
      <div className="pf-stats">
        <div className="pf-stat"><div className="pf-stat-val">{dreams.length}</div><div className="pf-stat-lbl">DREAMS</div></div>
        <div className="pf-stat-div" />
        <div className="pf-stat"><div className="pf-stat-val">{totalLikes.toLocaleString()}</div><div className="pf-stat-lbl">LIKES</div></div>
        <div className="pf-stat-div" />
        {/* Mirrors the mobile profile — the streak was returned by the API all
            along and shown on neither platform. */}
        <div className="pf-stat">
          <div className={'pf-stat-val' + (streak > 0 ? ' streak' : '')}>
            {streak > 0 ? streak + ' ' + FIRE : '0'}
          </div>
          <div className="pf-stat-lbl">DAY STREAK</div>
        </div>
      </div>

      {/* Edit + Share */}
      <div className="pf-actions">
        <button className="btn btn-primary pf-edit" onClick={() => navigate('/profile/edit')}>✎ Edit Profile</button>
        <button className="btn pf-share" onClick={shareProfile} title="Share profile">↗</button>
      </div>

      {/* Dream journal */}
      <div className="pf-rule" />
      <div className="pf-section">
        <span className="pf-section-lbl">DREAM JOURNAL</span>
        <span className="pf-section-count">{shown.length} {shown.length === 1 ? 'entry' : 'entries'}</span>
      </div>

      <div className="pf-filters">
        {[['all', 'All', dreams.length], ['public', '🌐 Public', pubCount], ['private', '🔒 Private', dreams.length - pubCount]].map(([k, label, n]) => (
          <button key={k} className={'pf-filter' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>{label} {n}</button>
        ))}
      </div>

      {(() => {
        if (shown.length === 0) return (
          <div className="pf-empty">
            <div className="pf-empty-ico">🌙</div>
            <div className="pf-empty-txt">No dreams yet</div>
            <div className="pf-empty-sub">Record your first dream to begin your journal</div>
            <button className="btn btn-primary btn-lg" onClick={() => navigate('/create')}>🎙 Record a Dream</button>
          </div>
        );

        // ── Dream Calendar: group the (filtered) journal by month ──────────
        const byMonth = new Map();
        shown.forEach((d) => {
          const dt = new Date(d.created_at);
          const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
          if (!byMonth.has(key)) byMonth.set(key, { key, date: new Date(dt.getFullYear(), dt.getMonth(), 1), dreams: [] });
          byMonth.get(key).dreams.push(d);
        });
        const months = [...byMonth.values()].sort((a, b) => b.date - a.date);
        const openGroup = openMonth && months.find((m) => m.key === openMonth);

        // Drill-in: one month's dreams
        if (openGroup) return (
          <>
            <div className="pf-month-head">
              <button className="ep-back pf-month-back" onClick={() => setOpenMonth(null)}>‹</button>
              <div>
                <div className="pf-month-title">{openGroup.date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</div>
                <div className="pf-section-count">{openGroup.dreams.length} {openGroup.dreams.length === 1 ? 'dream' : 'dreams'}</div>
              </div>
            </div>
            <div className="pf-journal">
              {openGroup.dreams.map((item) => (
                <JournalCard key={item.id} item={item} onPress={openPost} onDelete={handleDelete} />
              ))}
            </div>
          </>
        );

        // Month grid: a box per month with a collage of that month's dreams
        return (
          <div className="pf-months">
            {months.map((m) => {
              // Photo collage uses ONLY image-backed dreams; a month with no
              // images becomes a constellation star-map of its dreams.
              const imgs = m.dreams.filter((d) => d.image_url).slice(0, 4);
              // dominant mood color of the month drives the glow
              const counts = {};
              m.dreams.forEach((d) => { const c = moodColor(d); counts[c] = (counts[c] || 0) + 1; });
              const glow = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
              return (
                <button key={m.key} className="month-card" style={{ '--mc': glow }} onClick={() => setOpenMonth(m.key)}>
                  <div className={'month-collage n' + Math.max(1, Math.min(imgs.length, 4))}>
                    {imgs.length
                      ? imgs.map((d) => <img key={d.id} src={d.thumb_url || d.image_url} alt="" loading="lazy" />)
                      : <Constellation dreams={m.dreams} />}
                    <span className="month-count">🌙 {m.dreams.length}</span>
                  </div>
                  <div className="month-label">{m.date.toLocaleDateString(undefined, { month: 'long' })}</div>
                  <div className="month-year">{m.date.getFullYear()}</div>
                </button>
              );
            })}
          </div>
        );
      })()}
    </div>
  );
}
