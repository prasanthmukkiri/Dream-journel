import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { api } from '../lib/api';
import { COUNTRIES } from '../lib/countries';
import { sanitizeUsername, validateUsername, USERNAME_MAX, USERNAME_HINT } from '../lib/username';

const SEX_OPTIONS = ['Male', 'Female', 'Non-binary', 'Prefer not to say'];

// Social/phone signups land here with a temp username and no dob/sex/country.
// They must finish these before entering the app (enforced by the router gate).
export default function CompleteProfile() {
  const navigate = useNavigate();
  const { setUser, logout } = useAuth();

  const [username, setUsername] = useState('');
  const [originalUsername, setOriginalUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState('idle'); // idle|checking|available|taken
  const usernameTimer = useRef(null);
  const [dob, setDob] = useState('');
  const [country, setCountry] = useState('');
  const [sex, setSex] = useState('');
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    api.me().then((r) => {
      const u = r.user || {};
      if (u.username) { setUsername(u.username); setOriginalUsername(u.username); }
      if (u.dob) setDob(String(u.dob).slice(0, 10));
      if (u.country) setCountry(u.country);
      if (u.sex) setSex(u.sex);
    }).catch(() => {});
  }, []);

  const handleUsernameChange = (val) => {
    const clean = sanitizeUsername(val);
    setUsername(clean);
    setErrors((e) => ({ ...e, username: null }));
    if (usernameTimer.current) clearTimeout(usernameTimer.current);
    if (clean === originalUsername) { setUsernameStatus('idle'); return; }
    if (validateUsername(clean)) { setUsernameStatus('idle'); return; }
    setUsernameStatus('checking');
    usernameTimer.current = setTimeout(async () => {
      try {
        const data = await api.checkUsername(clean);
        setUsernameStatus(data.available ? 'available' : 'taken');
        if (!data.available) setErrors((e) => ({ ...e, username: data.reason || 'Username already taken' }));
      } catch { setUsernameStatus('idle'); }
    }, 500);
  };

  const handleSave = async () => {
    const e = {};
    const unameErr = validateUsername(username);
    if (unameErr) e.username = unameErr;
    else if (usernameStatus === 'taken') e.username = 'Username already taken';
    if (!dob) e.dob = 'Required';
    if (!country) e.country = 'Required';
    if (!sex) e.sex = 'Required';
    if (Object.keys(e).length) { setErrors(e); return; }
    setLoading(true);
    try {
      const payload = { username: username.trim().toLowerCase(), dob, country, sex };
      const res = await api.updateProfile(payload);
      if (setUser && res.user) setUser((prev) => ({ ...prev, ...res.user }));
      navigate('/onboarding', { replace: true });
    } catch (err) {
      setErrors({ submit: err.message || 'Could not save. Please try again.' });
    } finally { setLoading(false); }
  };

  return (
    <div className="auth">
      <div className="auth-hero">
        <div className="halo" />
        <div className="brand-word" style={{ fontSize: 22, marginBottom: 26 }}>Hallune</div>
        <h1>One more step<br />to make it yours.</h1>
        <p>Pick a username and a couple of details — this sets up your profile so you can start dreaming.</p>
      </div>

      <div className="auth-panel auth-panel-scroll">
        <div className="auth-card auth-card-wide">
          <div className="reg-head"><h2>Complete your profile</h2></div>
          <div className="step-label">PROFILE DETAILS</div>

          <label className="label">Username</label>
          <div className={'input-row uname' + (usernameStatus === 'available' ? ' ok' : '') + (errors.username ? ' bad' : '')}>
            <span className="at">@</span>
            <input className="input bare" autoComplete="off" maxLength={USERNAME_MAX} placeholder="choose_a_username" value={username} onChange={(e) => handleUsernameChange(e.target.value)} />
            {usernameStatus === 'checking' ? <span className="uname-status dim">…</span> : null}
            {usernameStatus === 'available' ? <span className="uname-status good">✓</span> : null}
            {usernameStatus === 'taken' ? <span className="uname-status bad">✕</span> : null}
          </div>
          {usernameStatus === 'available'
            ? <div className="field-ok">Username available</div>
            : (errors.username ? <div className="field-err">{errors.username}</div> : <div className="field-hint">{USERNAME_HINT}</div>)}

          <label className="label">Date of birth</label>
          <input className={'input' + (errors.dob ? ' input-err' : '')} type="date" value={dob} max={new Date().toISOString().slice(0, 10)} min="1920-01-01" onChange={(e) => setDob(e.target.value)} />
          {errors.dob ? <div className="field-err">{errors.dob}</div> : null}

          <label className="label">Country</label>
          <select className={'input select' + (errors.country ? ' input-err' : '')} value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">Select your country</option>
            {COUNTRIES.map((c) => <option key={c.name} value={c.name}>{c.flag} {c.name}</option>)}
          </select>
          {errors.country ? <div className="field-err">{errors.country}</div> : null}

          <label className="label">Sex</label>
          <div className="pills">
            {SEX_OPTIONS.map((o) => (
              <button type="button" key={o} className={'pill' + (sex === o ? ' pill-on' : '')} onClick={() => setSex(o)}>{o}</button>
            ))}
          </div>
          {errors.sex ? <div className="field-err">{errors.sex}</div> : null}

          {errors.submit ? <div className="auth-err">{errors.submit}</div> : null}

          <button className="btn btn-primary btn-block btn-lg" style={{ marginTop: 22 }} onClick={handleSave} disabled={loading}>
            {loading ? <span className="spinner" /> : 'Continue →'}
          </button>

          {/* Escape hatch — e.g. signed in with the wrong Google account. */}
          <button type="button" className="link-btn" style={{ display: 'block', margin: '14px auto 0', background: 'none', border: 'none', color: 'var(--subtitle)', fontSize: 13, cursor: 'pointer' }}
            onClick={() => { logout(); navigate('/login', { replace: true }); }}>
            Not you? Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
