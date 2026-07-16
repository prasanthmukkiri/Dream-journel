import React, { useState } from 'react';
import { adminApi } from '../adminApi';
import AdminShell from '../AdminShell.jsx';

export default function AdminSecurity() {
  const [setup, setSetup] = useState(null); // { qr, secret }
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [done, setDone] = useState(false);
  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2600); };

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
    <AdminShell title="Security" subtitle="Protect your admin account">
      {toast ? <div className="adm-toast">{toast}</div> : null}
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
