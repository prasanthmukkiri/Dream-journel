import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../auth.jsx';

// Auto-detected device string for the web, e.g. "Web · Chrome · Windows".
function detectDevice() {
  const ua = navigator.userAgent || '';
  let os = 'Unknown OS';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Linux/i.test(ua)) os = 'Linux';
  let browser = 'Browser';
  const m = ua.match(/(Edg|OPR|Chrome|Firefox|Safari)\/(\d+)/);
  if (m) browser = (m[1] === 'Edg' ? 'Edge' : m[1] === 'OPR' ? 'Opera' : m[1]) + ' ' + m[2];
  return ['Web', browser, os].filter(Boolean).join(' · ');
}

export default function Feedback() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const isBug = params.get('type') !== 'feature';

  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState('');
  const [done, setDone] = useState(false);
  const device = detectDevice();

  useEffect(() => { if (user?.email) setEmail(user.email); }, [user]);

  const cfg = isBug
    ? { title: 'Report a Bug', icon: '🐞', color: '#f87171', ph1: 'What went wrong?', ph2: 'Steps to reproduce, what you expected, and what happened…', cta: 'Send bug report' }
    : { title: 'Request a Feature', icon: '💡', color: '#fbbf24', ph1: 'What would you love to see?', ph2: 'Describe the feature and why it would help…', cta: 'Send request' };

  const submit = async () => {
    if (title.trim().length < 3) { setMsg('Please give a short summary first.'); return; }
    if (details.trim().length < 5) { setMsg('Please describe it in a few words so we can help.'); return; }
    setMsg(''); setSending(true);
    try {
      if (isBug) await api.submitBugReport(title.trim(), details.trim(), email.trim(), device);
      else await api.submitFeatureRequest(title.trim(), details.trim(), email.trim());
      setDone(true);
    } catch { setMsg('Could not send. Please check your connection and try again.'); }
    finally { setSending(false); }
  };

  if (done) {
    return (
      <div className="settings">
        <div className="fb-done">
          <div className="fb-done-ico" style={{ background: cfg.color + '22' }}>{cfg.icon}</div>
          <h2>Thank you!</h2>
          <p>{isBug ? 'Your bug report was sent to our team.' : 'Your idea was sent to our team. We read every one.'}</p>
          <button className="btn btn-primary" onClick={() => navigate('/help')}>Back to Help</button>
        </div>
      </div>
    );
  }

  return (
    <div className="settings">
      <div className="editp-head">
        <button className="ep-back" onClick={() => navigate('/help')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>{cfg.title}</h1>
        <span style={{ width: 38 }} />
      </div>

      <div className="fb-icon" style={{ background: cfg.color + '22' }}>{cfg.icon}</div>

      <label className="label">Title</label>
      <input className="input" value={title} maxLength={100} placeholder={cfg.ph1} onChange={(e) => setTitle(e.target.value)} />

      <label className="label">Details</label>
      <textarea className="input ep-bio" style={{ minHeight: 140 }} value={details} maxLength={2000} placeholder={cfg.ph2} onChange={(e) => setDetails(e.target.value)} />

      <label className="label">Your email</label>
      <input className="input" type="email" value={email} placeholder="you@example.com — so we can follow up" onChange={(e) => setEmail(e.target.value)} />

      {isBug ? (
        <div className="fb-device">
          <span>📱 {device}</span>
          <span className="fb-device-tag">auto-detected</span>
        </div>
      ) : null}

      {msg ? <div className="auth-err" style={{ marginTop: 16 }}>{msg}</div> : null}

      <button className="btn btn-primary btn-block btn-lg" style={{ marginTop: 22 }} onClick={submit} disabled={sending}>
        {sending ? <span className="spinner" /> : cfg.cta}
      </button>
    </div>
  );
}
