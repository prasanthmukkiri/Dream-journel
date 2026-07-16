import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../auth.jsx';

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

function Toggle({ on, onChange }) {
  return (
    <button className={'switch' + (on ? ' on' : '')} onClick={() => onChange(!on)} role="switch" aria-checked={on}>
      <span className="switch-knob" />
    </button>
  );
}

function Row({ icon, label, sub, onClick, right, danger, color }) {
  return (
    <button className={'set-row' + (danger ? ' danger' : '')} onClick={onClick} disabled={!onClick && !right}>
      <span className="set-ico" style={color ? { background: color + '22', color } : undefined}>{icon}</span>
      <span className="set-body">
        <span className="set-lbl">{label}</span>
        {sub ? <span className="set-sub">{sub}</span> : null}
      </span>
      {right || (onClick ? <span className="set-chev">›</span> : null)}
    </button>
  );
}

export default function Settings() {
  const navigate = useNavigate();
  const { user, logout, setUser } = useAuth();
  const [prefs, setPrefs] = useState({ push_enabled: true, public_profile: true, show_in_feed: true, allow_matches: true });
  const [toast, setToast] = useState('');
  const [confirm, setConfirm] = useState(false); // logout confirm

  useEffect(() => {
    api.me().then((r) => { if (r.user && setUser) setUser((p) => ({ ...p, ...r.user })); }).catch(() => {});
    api.getSettings().then((r) => { if (r?.settings) setPrefs(r.settings); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setPref = async (key, value) => {
    const prev = prefs;
    setPrefs((p) => ({ ...p, [key]: value }));
    try { await api.updateSettings({ [key]: value }); }
    catch { setPrefs(prev); }
  };

  const soon = (what) => { setToast(`${what} is coming to web soon.`); setTimeout(() => setToast(''), 2200); };

  const doLogout = () => { logout(); navigate('/login'); };

  const zodiac = getZodiac(user?.dob);
  const avatar = user?.avatar_url || `https://api.dicebear.com/7.x/thumbs/png?seed=${user?.username || 'me'}`;

  return (
    <div className="settings">
      {toast ? <div className="pf-toast">{toast}</div> : null}
      <div className="page-head"><h1 className="page-title">Settings</h1></div>

      {/* Profile summary → edit */}
      <button className="set-profile" onClick={() => navigate('/profile/edit')}>
        <span className="set-profile-ring"><img src={avatar} alt="" /></span>
        <span className="set-profile-meta">
          <span className="set-profile-name">{user?.full_name || user?.username || 'Dreamer'}</span>
          <span className="set-profile-sub">@{user?.username || 'you'}{zodiac ? `  ·  ${zodiac.emoji} ${zodiac.sign}` : ''}</span>
        </span>
        <span className="set-edit-pill">Edit</span>
      </button>

      <div className="set-section">PERSONAL</div>
      <div className="set-card">
        <Row icon="👤" color="#8b5cf6" label="Personal Information" sub="Height, weight, sex, country & more" onClick={() => navigate('/settings/personal')} />
        <Row icon="✨" label="Zodiac Sign" sub={zodiac ? `${zodiac.emoji} ${zodiac.sign}` : 'Set your date of birth first'} />
      </div>

      <div className="set-section">ACCOUNT</div>
      <div className="set-card">
        <Row icon="💎" color="#f97316" label="Premium +" sub="Unlimited AI dreams & HD videos" onClick={() => soon('Premium+')} />
        <Row icon="🔒" label="Change Password" sub="Reset via an emailed code" onClick={() => navigate('/forgot-password')} />
        <Row icon="🔔" label="Notifications" sub="Push alerts for follows, matches & messages" right={<Toggle on={!!prefs.push_enabled} onChange={(v) => setPref('push_enabled', v)} />} />
        <Row icon="📊" label="My Dream Report" sub="Sleep patterns & analytics" onClick={() => soon('Dream Report')} />
      </div>

      <div className="set-section">PUBLIC SETTINGS</div>
      <div className="set-card">
        <Row icon="🌐" label="Public Profile" sub="Others can discover you in search & on the globe" right={<Toggle on={!!prefs.public_profile} onChange={(v) => setPref('public_profile', v)} />} />
        <Row icon="👁️" label="Show in Dream Feed" sub="Your public dreams appear in others' feeds" right={<Toggle on={!!prefs.show_in_feed} onChange={(v) => setPref('show_in_feed', v)} />} />
        <Row icon="🧑‍🤝‍🧑" label="Allow Dream Matches" sub="Match & connect with similar dreamers" right={<Toggle on={!!prefs.allow_matches} onChange={(v) => setPref('allow_matches', v)} />} />
      </div>

      <div className="set-section">HELP</div>
      <div className="set-card">
        <Row icon="🛟" color="#22d3ee" label="Help & Support" sub="FAQs, contact, report a bug, privacy, terms & more" onClick={() => navigate('/help')} />
      </div>

      <div className="set-section">DANGER ZONE</div>
      <div className="set-card">
        <Row icon="🚪" danger label="Logout" onClick={() => setConfirm(true)} />
      </div>

      {confirm ? (
        <div className="set-modal" onClick={() => setConfirm(false)}>
          <div className="set-dialog" onClick={(e) => e.stopPropagation()}>
            <h3>Log out?</h3>
            <p>You can sign back in anytime.</p>
            <div className="set-dialog-actions">
              <button className="btn" onClick={() => setConfirm(false)}>Cancel</button>
              <button className="btn set-danger-btn" onClick={doLogout}>Log out</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
