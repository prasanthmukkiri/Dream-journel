import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { smartBack } from '../utils/smartBack';
import { Lock, Mail } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../auth.jsx';

const okStyle = { marginTop: 12, color: '#34d399', fontSize: 13, fontWeight: 600 };

export default function AccountSecurity() {
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const [me, setMe] = useState(null); // { has_password, email }

  // Password form
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwErr, setPwErr] = useState(''); const [pwMsg, setPwMsg] = useState('');

  // Email form
  const [stage, setStage] = useState('idle'); // idle | code
  const [newEmail, setNewEmail] = useState('');
  const [emailPw, setEmailPw] = useState('');
  const [otp, setOtp] = useState('');
  const [emBusy, setEmBusy] = useState(false);
  const [emErr, setEmErr] = useState(''); const [emMsg, setEmMsg] = useState('');

  useEffect(() => { api.me().then((d) => setMe(d.user)).catch(() => {}); }, []);
  const hasPw = me ? !!me.has_password : true;

  const changePassword = async () => {
    setPwErr(''); setPwMsg('');
    if (newPw.length < 8) { setPwErr('New password must be at least 8 characters.'); return; }
    if (newPw !== confirmPw) { setPwErr('New passwords don’t match.'); return; }
    setPwBusy(true);
    try {
      const r = await api.changePassword(hasPw ? curPw : '', newPw);
      setPwMsg(r.message || 'Password updated.'); setCurPw(''); setNewPw(''); setConfirmPw('');
      setMe((m) => ({ ...m, has_password: true }));
    } catch (e) { setPwErr(e.message || 'Could not change password.'); }
    finally { setPwBusy(false); }
  };

  const requestEmail = async () => {
    setEmErr(''); setEmMsg('');
    if (!/^\S+@\S+\.\S+$/.test(newEmail.trim())) { setEmErr('Enter a valid email address.'); return; }
    setEmBusy(true);
    try {
      const r = await api.requestEmailChange(newEmail.trim(), hasPw ? emailPw : undefined);
      setStage('code');
      setEmMsg(r.devOtp ? `Dev code: ${r.devOtp}` : 'We sent a 6-digit code to your new email.');
    } catch (e) { setEmErr(e.message || 'Could not send the code.'); }
    finally { setEmBusy(false); }
  };

  const confirmEmail = async () => {
    setEmErr(''); setEmMsg('');
    if (otp.trim().length !== 6) { setEmErr('Enter the 6-digit code.'); return; }
    setEmBusy(true);
    try {
      const r = await api.confirmEmailChange(newEmail.trim(), otp.trim());
      setEmMsg('Email updated ✓'); setStage('idle'); setOtp(''); setEmailPw(''); setNewEmail('');
      setMe((m) => ({ ...m, email: r.email }));
      setUser && setUser((u) => (u ? { ...u, email: r.email } : u));
    } catch (e) { setEmErr(e.message || 'Could not verify the code.'); }
    finally { setEmBusy(false); }
  };

  return (
    <div className="create">
      <div className="editp-head">
        <button className="ep-back" onClick={() => smartBack(navigate, '/settings')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>Account & Security</h1>
        <span style={{ width: 38 }} />
      </div>

      {/* Password */}
      <div className="set-card" style={{ padding: 18, marginBottom: 18 }}>
        <h3 style={{ margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: 8 }}><Lock size={16} /> {hasPw ? 'Change password' : 'Set a password'}</h3>
        <p className="dim" style={{ fontSize: 13, margin: '0 0 14px' }}>
          {hasPw ? 'Enter your current password and choose a new one.' : 'You signed in with Google — set a password to also log in with email.'}
        </p>
        {hasPw ? (
          <>
            <label className="label">Current password</label>
            <input className="input" type="password" autoComplete="current-password" value={curPw} onChange={(e) => setCurPw(e.target.value)} placeholder="Current password" />
          </>
        ) : null}
        <label className="label">New password</label>
        <input className="input" type="password" autoComplete="new-password" value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="At least 8 characters" />
        <label className="label">Confirm new password</label>
        <input className="input" type="password" autoComplete="new-password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} placeholder="Re-enter new password" />
        {pwErr ? <div className="auth-err" style={{ marginTop: 12 }}>{pwErr}</div> : null}
        {pwMsg ? <div style={okStyle}>{pwMsg}</div> : null}
        <button className="btn btn-primary btn-block" style={{ marginTop: 14 }} disabled={pwBusy} onClick={changePassword}>
          {pwBusy ? <span className="spinner" /> : (hasPw ? 'Change password' : 'Set password')}
        </button>
      </div>

      {/* Email */}
      <div className="set-card" style={{ padding: 18 }}>
        <h3 style={{ margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: 8 }}><Mail size={16} /> Change email</h3>
        <p className="dim" style={{ fontSize: 13, margin: '0 0 14px' }}>Current: <strong>{me?.email || '—'}</strong></p>
        {stage === 'idle' ? (
          <>
            <label className="label">New email</label>
            <input className="input" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="you@example.com" />
            {hasPw ? (
              <>
                <label className="label">Current password</label>
                <input className="input" type="password" autoComplete="current-password" value={emailPw} onChange={(e) => setEmailPw(e.target.value)} placeholder="Confirm it’s you" />
              </>
            ) : null}
            {emErr ? <div className="auth-err" style={{ marginTop: 12 }}>{emErr}</div> : null}
            {emMsg ? <div style={okStyle}>{emMsg}</div> : null}
            <button className="btn btn-primary btn-block" style={{ marginTop: 14 }} disabled={emBusy} onClick={requestEmail}>
              {emBusy ? <span className="spinner" /> : 'Send verification code'}
            </button>
          </>
        ) : (
          <>
            <label className="label">Enter the 6-digit code sent to {newEmail}</label>
            <input className="input" inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} placeholder="123456" />
            {emErr ? <div className="auth-err" style={{ marginTop: 12 }}>{emErr}</div> : null}
            {emMsg ? <div style={okStyle}>{emMsg}</div> : null}
            <button className="btn btn-primary btn-block" style={{ marginTop: 14 }} disabled={emBusy} onClick={confirmEmail}>
              {emBusy ? <span className="spinner" /> : 'Verify & update email'}
            </button>
            <button className="btn btn-block" style={{ marginTop: 8 }} onClick={() => { setStage('idle'); setOtp(''); setEmErr(''); setEmMsg(''); }}>Cancel</button>
          </>
        )}
      </div>
    </div>
  );
}
