import React, { useEffect, useState } from 'react';
import { User, Sparkles, Lock, Bell, BarChart3, AlarmClock, Clock, CalendarDays, Globe2, Eye, Users, LifeBuoy, LogOut, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { smartBack } from '../utils/smartBack';
import { api } from '../lib/api';
import { useAuth } from '../auth.jsx';
import { enableWebPush, disableWebPush } from '../lib/webPush';
import { fallbackAvatar } from '../utils/avatar';

// 14 -> "2:00 PM". Reminder times are shown the way a person would say one.
const fmtTime = (h, m) => {
  const hh = ((Number(h) % 24) + 24) % 24;
  const ampm = hh < 12 ? 'AM' : 'PM';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(Number(m) || 0).padStart(2, '0')} ${ampm}`;
};

// The scheduler only has half-hour slots (see dreamReminderScheduler.js), so a
// picked time is rounded — and the row then SHOWS the rounded time rather than
// quietly storing something different from what was chosen.
const roundToSlot = (hh, mm) => {
  let h = hh;
  let m = mm < 15 ? 0 : mm < 45 ? 30 : 60;
  if (m === 60) { m = 0; h = (h + 1) % 24; }
  return { h, m };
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

function Toggle({ on, onChange }) {
  return (
    <button className={'switch' + (on ? ' on' : '')} onClick={() => onChange(!on)} role="switch" aria-checked={on}>
      <span className="switch-knob" />
    </button>
  );
}

function Row({ icon, label, sub, onClick, right, danger, color }) {
  // A row is a <div>, not a <button>, so toggle rows (which embed a <button>
  // switch in `right`) don't nest a button inside a button. Clickable rows get
  // button semantics via role + keyboard handling.
  const clickable = !!onClick;
  return (
    <div
      className={'set-row' + (danger ? ' danger' : '') + (clickable ? ' clickable' : '')}
      onClick={onClick}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
    >
      <span className="set-ico" style={color ? { background: color + '22', color } : undefined}>{icon}</span>
      <span className="set-body">
        <span className="set-lbl">{label}</span>
        {sub ? <span className="set-sub">{sub}</span> : null}
      </span>
      {right || (onClick ? <span className="set-chev">›</span> : null)}
    </div>
  );
}

export default function Settings() {
  const navigate = useNavigate();
  const { user, logout, setUser } = useAuth();
  const [prefs, setPrefs] = useState({ push_enabled: true, public_profile: true, show_in_feed: true, allow_matches: true,
    reminder_enabled: false, reminder_hour: 8, reminder_minute: 0, weekly_report_enabled: true });
  const [toast, setToast] = useState('');
  const [confirm, setConfirm] = useState(false); // logout confirm
  const [delConfirm, setDelConfirm] = useState(false); // delete-account confirm
  const [deleting, setDeleting] = useState(false);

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
  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 3200); };

  // The Notifications toggle controls BOTH the server preference (which also
  // gates mobile FCM) AND this browser's web-push subscription.
  const toggleNotifications = async (v) => {
    setPref('push_enabled', v);
    if (v) {
      const r = await enableWebPush();
      if (r.ok) flash('🔔 Notifications enabled on this device.');
      else if (r.reason === 'ios-add-to-home') flash('On iPhone, add Hallune to your Home Screen first, then enable alerts.');
      else if (r.reason === 'denied') flash('Notifications are blocked — allow them in your browser’s site settings.');
      else if (r.reason === 'unsupported') flash('This browser doesn’t support web notifications.');
      // 'not-configured'/'dismissed' → stay quiet; the server pref is still saved.
    } else {
      await disableWebPush();
    }
  };

  const doLogout = () => { logout(); navigate('/login', { replace: true }); };
  const doDeleteAccount = async () => {
    setDeleting(true);
    try { await api.deleteAccount(); } catch { /* proceed to sign-out regardless */ }
    logout(); navigate('/login', { replace: true });
  };

  const zodiac = getZodiac(user?.dob);
  const avatar = user?.avatar_url || fallbackAvatar(user?.username || 'me');

  return (
    <div className="settings">
      {toast ? <div className="pf-toast">{toast}</div> : null}
      <div className="page-head" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button className="ep-back" onClick={() => smartBack(navigate, '/')}>‹</button>
        <h1 className="page-title">Settings</h1>
      </div>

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
        <Row icon={<User size={16} />} color="#8b5cf6" label="Personal Information" sub="Date of birth, sex & country" onClick={() => navigate('/settings/personal')} />
        <Row icon={<Sparkles size={16} />} label="Zodiac Sign" sub={zodiac ? `${zodiac.emoji} ${zodiac.sign}` : 'Set your date of birth first'} />
      </div>

      <div className="set-section">ACCOUNT</div>
      <div className="set-card">
        <Row icon={<Lock size={16} />} label="Password & Email" sub="Change your password or account email" onClick={() => navigate('/settings/security')} />
        <Row icon={<Bell size={16} />} label="Notifications" sub="Push alerts for follows, matches & messages" right={<Toggle on={!!prefs.push_enabled} onChange={toggleNotifications} />} />
        {/* A dream fades within minutes of waking, so this is the one
            notification that decides whether the habit forms. Off until asked
            for. Mirrors the mobile Settings screen. */}
        <Row
          icon={<AlarmClock size={16} />}
          label="Morning reminder"
          sub={prefs.reminder_enabled
            ? `Every day at ${fmtTime(prefs.reminder_hour, prefs.reminder_minute)}`
            : 'A nudge to write your dream before it fades'}
          right={<Toggle on={!!prefs.reminder_enabled} onChange={(v) => setPref('reminder_enabled', v)} />}
        />
        {prefs.reminder_enabled ? (
          <Row
            icon={<Clock size={16} />}
            label="Reminder time"
            sub={`Scheduled for ${fmtTime(prefs.reminder_hour, prefs.reminder_minute)}`}
            right={(
              // step=1800 asks the browser for half-hour granularity, matching
              // the scheduler's slots; the value is still rounded on change,
              // because a browser is free to ignore step.
              <input
                type="time"
                className="set-time"
                step={1800}
                value={`${String(prefs.reminder_hour).padStart(2, '0')}:${String(prefs.reminder_minute).padStart(2, '0')}`}
                onChange={(e) => {
                  const [hh, mm] = e.target.value.split(':').map(Number);
                  if (!Number.isInteger(hh) || !Number.isInteger(mm)) return;
                  const { h, m } = roundToSlot(hh, mm);
                  setPref('reminder_hour', h);
                  setPref('reminder_minute', m);
                }}
              />
            )}
          />
        ) : null}
        {/* Was a "coming soon" dialog — shipped as a promise with nothing
            behind it. Mirrors the mobile Settings row. */}
        <Row icon={<BarChart3 size={16} />} label="My Dream Report" sub="Recurring symbols, moods & rhythm" onClick={() => navigate('/settings/report')} />
        {/* On by default, unlike the morning reminder — weekly, and it carries a
            real fact about your own dreams. Mirrors the mobile Settings row. */}
        <Row
          icon={<CalendarDays size={16} />}
          label="Weekly report"
          sub="A Sunday summary of what your dreams kept returning to"
          right={<Toggle on={!!prefs.weekly_report_enabled} onChange={(v) => setPref('weekly_report_enabled', v)} />}
        />
      </div>

      <div className="set-section">PUBLIC SETTINGS</div>
      <div className="set-card">
        <Row icon={<Globe2 size={16} />} label="Public Profile" sub="Others can discover you in search & on the globe" right={<Toggle on={!!prefs.public_profile} onChange={(v) => setPref('public_profile', v)} />} />
        <Row icon={<Eye size={16} />} label="Show in Dream Feed" sub="Your public dreams appear in others' feeds" right={<Toggle on={!!prefs.show_in_feed} onChange={(v) => setPref('show_in_feed', v)} />} />
        <Row icon={<Users size={16} />} label="Allow Dream Matches" sub="Match & connect with similar dreamers" right={<Toggle on={!!prefs.allow_matches} onChange={(v) => setPref('allow_matches', v)} />} />
      </div>

      <div className="set-section">HELP</div>
      <div className="set-card">
        <Row icon={<LifeBuoy size={16} />} color="#22d3ee" label="Help & Support" sub="FAQs, contact, report a bug, privacy, terms & more" onClick={() => navigate('/help')} />
      </div>

      <div className="set-section">ACCOUNT ACTIONS</div>
      <div className="set-card">
        <Row icon={<LogOut size={16} />} label="Log out" onClick={() => setConfirm(true)} />
      </div>

      <div className="set-section">DANGER ZONE</div>
      <div className="set-card">
        <Row icon={<Trash2 size={16} />} danger label="Delete Account" sub="Permanently deletes all your dreams & data" onClick={() => setDelConfirm(true)} />
      </div>

      {confirm ? (
        <div className="set-modal" onClick={() => setConfirm(false)}>
          <div className="set-dialog" onClick={(e) => e.stopPropagation()}>
            <h3>Log out?</h3>
            <p>You can sign back in anytime.</p>
            <div className="set-dialog-actions">
              <button className="btn" onClick={() => setConfirm(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={doLogout}>Log out</button>
            </div>
          </div>
        </div>
      ) : null}

      {delConfirm ? (
        <div className="set-modal" onClick={() => !deleting && setDelConfirm(false)}>
          <div className="set-dialog" onClick={(e) => e.stopPropagation()}>
            <h3>Delete your account?</h3>
            <p>This permanently deletes all your dreams, messages, and data. This cannot be undone.</p>
            <div className="set-dialog-actions">
              <button className="btn" onClick={() => setDelConfirm(false)} disabled={deleting}>Cancel</button>
              <button className="btn set-danger-btn" onClick={doDeleteAccount} disabled={deleting}>{deleting ? <span className="spinner" /> : 'Delete forever'}</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
