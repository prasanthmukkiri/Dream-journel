import React, { useEffect, useState } from 'react';
import { adminApi } from '../adminApi';
import AdminShell from '../AdminShell.jsx';

const okStyle = { marginTop: 12, color: '#34d399', fontSize: 13, fontWeight: 700 };

export default function AdminSecurity() {
  const [toast, setToast] = useState('');
  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2600); };

  // Profile
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [pfBusy, setPfBusy] = useState(false); const [pfMsg, setPfMsg] = useState(''); const [pfErr, setPfErr] = useState('');

  // Password
  const [curPw, setCurPw] = useState(''); const [newPw, setNewPw] = useState(''); const [confirmPw, setConfirmPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false); const [pwMsg, setPwMsg] = useState(''); const [pwErr, setPwErr] = useState('');

  // 2FA
  const [setup, setSetup] = useState(null); // { qr, secret }
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    adminApi.me().then((d) => {
      const a = d.admin || d;
      setFullName(a.full_name || ''); setUsername(a.username || ''); setEmail(a.email || '');
      setDone(!!a.totp_enabled);
    }).catch(() => {});
  }, []);

  const saveProfile = async () => {
    setPfErr(''); setPfMsg('');
    if (username.trim().length < 3) { setPfErr('Username must be at least 3 characters.'); return; }
    setPfBusy(true);
    try {
      await adminApi.updateProfile({ fullName: fullName.trim(), username: username.trim().toLowerCase(), email: email.trim() });
      setPfMsg('Profile saved.');
    } catch (e) { setPfErr(e.message || 'Could not save profile.'); }
    finally { setPfBusy(false); }
  };

  const savePassword = async () => {
    setPwErr(''); setPwMsg('');
    if (newPw.length < 8) { setPwErr('New password must be at least 8 characters.'); return; }
    if (newPw !== confirmPw) { setPwErr('New passwords don’t match.'); return; }
    setPwBusy(true);
    try {
      await adminApi.changePassword(curPw, newPw);
      setPwMsg('Password changed.'); setCurPw(''); setNewPw(''); setConfirmPw('');
    } catch (e) { setPwErr(e.message || 'Could not change password.'); }
    finally { setPwBusy(false); }
  };

  const startSetup = async () => {
    setBusy(true);
    try { const d = await adminApi.setup2fa(); setSetup(d); } catch (e) { showToast(e.message || 'Failed'); }
    finally { setBusy(false); }
  };
  const enable = async () => {
    if (code.length !== 6) { showToast('Enter the 6-digit code.'); return; }
    setBusy(true);
    try { await adminApi.enable2fa(code); setDone(true); setSetup(null); setCode(''); showToast('Two-factor enabled 🔒'); }
    catch (e) { showToast(e.message || 'Invalid code'); }
    finally { setBusy(false); }
  };
  const disable = async () => {
    const c = window.prompt('Enter a current authenticator code to disable 2FA:');
    if (!c) return;
    try { await adminApi.disable2fa(c.replace(/\D/g, '')); setDone(false); showToast('Two-factor disabled'); }
    catch (e) { showToast(e.message || 'Failed'); }
  };

  return (
    <AdminShell title="Account & Security" subtitle="Your admin login, password & 2FA">
      {toast ? <div className="adm-toast">{toast}</div> : null}

      {/* Profile / login identity */}
      <div className="adm-card" style={{ maxWidth: 520 }}>
        <div className="adm-card-head"><h3>👤 Profile</h3></div>
        <label className="adm-label">Full name</label>
        <input className="adm-input" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your name" maxLength={100} />
        <label className="adm-label">Username</label>
        <input className="adm-input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="username" maxLength={50} />
        <label className="adm-label">Login email</label>
        <input className="adm-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        {pfErr ? <div className="adm-err">{pfErr}</div> : null}
        {pfMsg ? <div style={okStyle}>{pfMsg}</div> : null}
        <button className="adm-btn adm-btn-primary" style={{ marginTop: 14 }} disabled={pfBusy} onClick={saveProfile}>{pfBusy ? <span className="adm-spin" /> : 'Save profile'}</button>
      </div>

      {/* Password */}
      <div className="adm-card" style={{ maxWidth: 520 }}>
        <div className="adm-card-head"><h3>🔑 Change password</h3></div>
        <label className="adm-label">Current password</label>
        <input className="adm-input" type="password" autoComplete="current-password" value={curPw} onChange={(e) => setCurPw(e.target.value)} placeholder="Current password" />
        <label className="adm-label">New password</label>
        <input className="adm-input" type="password" autoComplete="new-password" value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="At least 8 characters" />
        <label className="adm-label">Confirm new password</label>
        <input className="adm-input" type="password" autoComplete="new-password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} placeholder="Re-enter new password" />
        {pwErr ? <div className="adm-err">{pwErr}</div> : null}
        {pwMsg ? <div style={okStyle}>{pwMsg}</div> : null}
        <button className="adm-btn adm-btn-primary" style={{ marginTop: 14 }} disabled={pwBusy} onClick={savePassword}>{pwBusy ? <span className="adm-spin" /> : 'Change password'}</button>
      </div>

      {/* 2FA */}
      <div className="adm-card" style={{ maxWidth: 520 }}>
        <div className="adm-card-head"><h3>🔐 Two-factor authentication</h3></div>
        <p className="adm-dim" style={{ fontSize: 14, lineHeight: 1.6 }}>Add a second layer of security. You'll enter a code from your authenticator app (Google Authenticator, Authy…) every time you sign in.</p>

        {setup ? (
          <div className="adm-2fa-setup">
            {setup.qr ? <img className="adm-2fa-qr" src={setup.qr} alt="2FA QR code" /> : null}
            <div className="adm-hint">Scan the QR, or enter this key manually:</div>
            <code className="adm-2fa-secret">{setup.secret}</code>
            <label className="adm-label">Enter the 6-digit code to confirm</label>
            <input className="adm-input adm-otp" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="••••••" />
            <button className="adm-btn adm-btn-primary" disabled={busy} onClick={enable}>{busy ? <span className="adm-spin" /> : 'Enable 2FA'}</button>
          </div>
        ) : done ? (
          <div className="adm-2fa-on">
            <div className="adm-badge ok" style={{ fontSize: 13 }}>✓ Two-factor is enabled</div>
            <button className="adm-btn adm-btn-danger" style={{ marginTop: 14 }} onClick={disable}>Disable 2FA</button>
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
            <button className="adm-btn adm-btn-primary" disabled={busy} onClick={startSetup}>{busy ? <span className="adm-spin" /> : 'Set up 2FA'}</button>
            <button className="adm-btn" onClick={disable}>I already have it — disable</button>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
