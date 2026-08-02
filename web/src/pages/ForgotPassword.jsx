import React, { useState } from 'react';
import { useNavigate, Navigate, Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { api } from '../lib/api';

export default function ForgotPassword() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState(1); // 1 = request code, 2 = enter code + new password
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');

  if (user) return <Navigate to="/" replace />;

  const sendCode = async (e) => {
    e.preventDefault();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { setErr('Enter a valid email address.'); return; }
    setErr(''); setBusy(true);
    try {
      const d = await api.forgotPassword(email.trim().toLowerCase());
      if (d.devOtp) setDevOtp(String(d.devOtp));
      setNotice('A reset code has been sent to your email.');
      setStep(2);
    } catch (e2) { setErr(e2.message || 'Could not send the reset code.'); }
    finally { setBusy(false); }
  };

  const resetPassword = async (e) => {
    e.preventDefault();
    if (otp.trim().length !== 6) { setErr('Enter the 6-digit code from your email.'); return; }
    if (newPassword.length < 8) { setErr('Password must be at least 8 characters.'); return; }
    if (newPassword !== confirmPassword) { setErr('Passwords do not match.'); return; }
    setErr(''); setBusy(true);
    try {
      await api.resetPassword(email.trim().toLowerCase(), otp.trim(), newPassword);
      navigate('/login', { replace: true, state: { reset: true } });
    } catch (e2) { setErr(e2.message || 'Could not reset your password.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="auth">
      <div className="auth-hero">
        <div className="halo" />
        <div className="brand-word" style={{ fontSize: 22, marginBottom: 26 }}>Hallune</div>
        <h1>Locked out?<br />Let's get you back in.</h1>
        <p>Enter your email and we'll send a code to reset your password. You'll be dreaming again in no time.</p>
      </div>

      <div className="auth-panel">
        {step === 1 ? (
          <form className="auth-card" onSubmit={sendCode} noValidate>
            <h2>Reset your password</h2>
            <div className="dim" style={{ fontSize: 14 }}>We'll email you a 6-digit reset code.</div>

            <label className="label">Email</label>
            <input className="input" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />

            {err ? <div className="auth-err">{err}</div> : null}

            <button className="btn btn-primary btn-block btn-lg" style={{ marginTop: 22 }} disabled={busy}>
              {busy ? <span className="spinner" /> : 'Send reset code'}
            </button>

            <div className="auth-switch"><Link to="/login">← Back to sign in</Link></div>
          </form>
        ) : (
          <form className="auth-card" onSubmit={resetPassword} noValidate>
            <h2>Enter your code</h2>
            <div className="dim" style={{ fontSize: 14 }}>Sent to <b style={{ color: 'var(--text)' }}>{email}</b>.</div>

            {devOtp ? <div className="auth-note">Dev code: <b>{devOtp}</b></div> : notice ? <div className="auth-note">{notice}</div> : null}

            <label className="label">Reset code</label>
            <input
              className="input otp-input"
              inputMode="numeric" maxLength={6} placeholder="••••••"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              autoFocus required
            />

            <label className="label">New password</label>
            <div className="input-row">
              <input className="input" type={showPass ? 'text' : 'password'} autoComplete="new-password" placeholder="At least 8 characters" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
              <button type="button" className="mini-btn ghost" onClick={() => setShowPass((v) => !v)}>{showPass ? 'Hide' : 'Show'}</button>
            </div>

            <label className="label">Confirm password</label>
            <input className="input" type={showPass ? 'text' : 'password'} autoComplete="new-password" placeholder="Re-enter password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />

            {err ? <div className="auth-err">{err}</div> : null}

            <button className="btn btn-primary btn-block btn-lg" style={{ marginTop: 22 }} disabled={busy}>
              {busy ? <span className="spinner" /> : 'Reset password'}
            </button>

            <div className="auth-switch">
              <button type="button" className="linklike" onClick={() => { setErr(''); setStep(1); }}>← Back</button>
              <span style={{ margin: '0 8px', color: 'var(--muted)' }}>·</span>
              <button type="button" className="linklike" onClick={sendCode} disabled={busy}>Resend code</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
