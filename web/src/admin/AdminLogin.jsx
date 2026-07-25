import React, { useState } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { useAdmin } from './AdminAuth.jsx';

export default function AdminLogin() {
  const { admin, login } = useAdmin();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [need2fa, setNeed2fa] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  if (admin) return <Navigate to="/admin" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const r = await login(email, password, need2fa ? totp : undefined);
      if (r.twoFactorRequired) { setNeed2fa(true); setBusy(false); return; }
      navigate('/admin');
    } catch (e2) {
      setErr(e2.message || 'Sign in failed.');
    } finally { setBusy(false); }
  };

  return (
    <div className="adm-login">
      <form className="adm-login-card" onSubmit={submit}>
        <div className="adm-login-brand"><span className="adm-logo">◎</span> Hallune <span className="adm-login-tag">Admin</span></div>
        <div className="adm-login-sub">Sign in to the control center.</div>

        <label className="adm-label">Email</label>
        <input className="adm-input" type="email" autoComplete="username" placeholder="admin@echodream.app" value={email} onChange={(e) => setEmail(e.target.value)} disabled={need2fa} required />

        <label className="adm-label">Password</label>
        <input className="adm-input" type="password" autoComplete="current-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} disabled={need2fa} required />

        {need2fa ? (
          <>
            <label className="adm-label">Authentication code</label>
            <input className="adm-input adm-otp" inputMode="numeric" maxLength={6} placeholder="6-digit code" value={totp} onChange={(e) => setTotp(e.target.value.replace(/\D/g, '').slice(0, 6))} autoFocus required />
            <div className="adm-hint">Enter the code from your authenticator app.</div>
          </>
        ) : null}

        {err ? <div className="adm-err">{err}</div> : null}

        <button className="adm-btn adm-btn-primary adm-btn-block" disabled={busy}>{busy ? <span className="adm-spin" /> : (need2fa ? 'Verify & sign in' : 'Sign in')}</button>
        {need2fa ? <button type="button" className="adm-linklike" onClick={() => { setNeed2fa(false); setTotp(''); setErr(''); }}>← Back</button> : null}
      </form>
    </div>
  );
}
