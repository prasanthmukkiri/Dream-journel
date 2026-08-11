import React, { useState, useCallback } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useNavigate, Navigate, Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { api, needsProfileCompletion } from '../lib/api';
import GoogleButton from '../components/GoogleButton.jsx';

export default function Login() {
  const { user, login, loginWithGoogle, loginWithPhone } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState('email'); // 'email' | 'phone'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [need2fa, setNeed2fa] = useState(false); // staff TOTP challenge
  const [totp, setTotp] = useState('');
  const [adminOtpMode, setAdminOtpMode] = useState(false); // super-admin email OTP
  const [adminOtp, setAdminOtp] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const justReset = location.state?.reset;

  if (user) return <Navigate to="/" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const r = await login(email.trim(), password, need2fa ? totp : undefined, adminOtpMode ? adminOtp : undefined);
      if (r?.twoFactorRequired) { setNeed2fa(true); setBusy(false); return; } // staff TOTP
      if (r?.adminOtpRequired) { setAdminOtpMode(true); if (r.devOtp) setAdminOtp(String(r.devOtp)); setBusy(false); return; } // super-admin email code
      if (r?.isAdmin) { navigate('/admin', { replace: true }); return; }       // route admins to the panel
      navigate('/', { replace: true });
    } catch (e2) {
      setErr(e2.message || 'Could not sign in.');
    } finally { setBusy(false); }
  };

  const fullPhone = () => `+91${phone.replace(/\D/g, '')}`;

  const sendPhoneCode = async () => {
    if (!/^[6-9]\d{9}$/.test(phone.replace(/\D/g, ''))) { setErr('Enter a valid 10-digit Indian mobile number.'); return; }
    setErr(''); setBusy(true);
    try {
      const d = await api.sendPhoneOtp(fullPhone());
      if (d.devOtp) setOtp(String(d.devOtp));
      setOtpSent(true);
    } catch (e2) { setErr(e2.message || 'Could not send the code.'); }
    finally { setBusy(false); }
  };

  const verifyPhone = async (e) => {
    e.preventDefault();
    if (otp.trim().length !== 6) { setErr('Enter the 6-digit code.'); return; }
    setErr(''); setBusy(true);
    try {
      await loginWithPhone(fullPhone(), otp.trim());
      navigate('/', { replace: true });
    } catch (e2) { setErr(e2.message || 'Invalid or expired code.'); }
    finally { setBusy(false); }
  };

  const onGoogle = useCallback(async (credential) => {
    setErr(''); setBusy(true);
    try { const d = await loginWithGoogle(credential); navigate(needsProfileCompletion(d?.user) ? '/complete-profile' : '/', { replace: true }); }
    catch (e2) { setErr(e2.message || 'Google sign-in failed.'); }
    finally { setBusy(false); }
  }, [loginWithGoogle, navigate]);

  const onGoogleError = useCallback((e2) => {
    setErr(e2?.message || 'Google sign-in is unavailable right now.');
  }, []);

  return (
    <div className="auth">
      <div className="auth-hero">
        <div className="halo" />
        <div className="brand-word auth-wordmark">Hallune</div>
        <div className="auth-eyebrow">AI Dream Journal</div>
        <h1>Your dreams,<br />brought to light.</h1>
        <p>Record a dream, watch it come to life with AI, and find the people who dreamt the same thing.</p>
      </div>

      <div className="auth-panel">
        {mode === 'email' ? (
          <form className="auth-card" onSubmit={submit}>
            <h2>Welcome back</h2>
            <div className="dim" style={{ fontSize: 14 }}>Sign in to continue to Hallune.</div>

            {justReset ? <div className="auth-note" style={{ background: 'rgba(34,211,238,.12)', borderColor: 'rgba(34,211,238,.35)', color: 'var(--cyan)' }}>✓ Password reset. Sign in with your new password.</div> : null}

            <label className="label">Email</label>
            <input className="input" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />

            <div className="label-row">
              <label className="label" style={{ margin: 0 }}>Password</label>
              <Link to="/forgot-password" className="forgot-link">Forgot password?</Link>
            </div>
            <div className="pass-wrap">
              <input className="input" type={showPass ? 'text' : 'password'} autoComplete="current-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} disabled={need2fa || adminOtpMode} required />
              <button type="button" className="pass-eye" tabIndex={-1} title={showPass ? 'Hide password' : 'Show password'} onClick={() => setShowPass((v) => !v)}>{showPass ? <EyeOff size={16} /> : <Eye size={16} />}</button>
            </div>

            {need2fa ? (
              <>
                <label className="label">Authentication code</label>
                <input className="input otp-input" inputMode="numeric" maxLength={6} placeholder="••••••" value={totp} onChange={(e) => setTotp(e.target.value.replace(/\D/g, '').slice(0, 6))} autoFocus required />
                <div className="auth-note" style={{ background: 'rgba(124,92,255,.12)', borderColor: 'rgba(124,92,255,.35)', color: 'var(--accent)' }}>🛡️ Admin account — enter the 6-digit code from your authenticator app.</div>
              </>
            ) : null}

            {adminOtpMode ? (
              <>
                <label className="label">Email verification code</label>
                <input className="input otp-input" inputMode="numeric" maxLength={6} placeholder="••••••" value={adminOtp} onChange={(e) => setAdminOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} autoFocus required />
                <div className="auth-note" style={{ background: 'rgba(124,92,255,.12)', borderColor: 'rgba(124,92,255,.35)', color: 'var(--accent)' }}>🔐 Super-admin — enter the 6-digit code we emailed to you.</div>
              </>
            ) : null}

            {err ? <div className="auth-err">{err}</div> : null}

            <button className="btn btn-primary btn-block btn-lg" style={{ marginTop: 22 }} disabled={busy}>
              {busy ? <span className="spinner" /> : (need2fa || adminOtpMode) ? 'Verify & sign in' : 'Sign in'}
            </button>

            {!need2fa && !adminOtpMode ? (
              <>
                {/* Phone/SMS OTP hidden for launch — needs an SMS provider + India DLT. Add back post-launch. */}
                <div className="auth-divider">OR</div>
                <div className="gbtn-wrap">
                  <GoogleButton onCredential={onGoogle} onError={onGoogleError} width={400} />
                </div>

                <div className="auth-switch">New to Hallune? <Link to="/register">Create an account</Link></div>
              </>
            ) : (
              <button type="button" className="linklike" style={{ display: 'block', margin: '16px auto 0' }} onClick={() => { setNeed2fa(false); setAdminOtpMode(false); setTotp(''); setAdminOtp(''); setErr(''); }}>← Back</button>
            )}
          </form>
        ) : (
          <form className="auth-card" onSubmit={otpSent ? verifyPhone : (e) => { e.preventDefault(); sendPhoneCode(); }}>
            <h2>Sign in with phone</h2>
            <div className="dim" style={{ fontSize: 14 }}>We'll text you a 6-digit code.</div>

            <label className="label">Mobile number</label>
            <div className="phone-row">
              <span className="phone-prefix">🇮🇳 +91</span>
              <input className="input" inputMode="tel" placeholder="10-digit number" value={phone} maxLength={10} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} disabled={otpSent} required />
            </div>

            {otpSent ? (
              <>
                <label className="label">Verification code</label>
                <input className="input otp-input" inputMode="numeric" maxLength={6} placeholder="••••••" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} autoFocus required />
              </>
            ) : null}

            {err ? <div className="auth-err">{err}</div> : null}

            <button className="btn btn-primary btn-block btn-lg" style={{ marginTop: 22 }} disabled={busy}>
              {busy ? <span className="spinner" /> : otpSent ? 'Verify & sign in' : 'Send code'}
            </button>

            <div className="auth-switch">
              {otpSent ? <button type="button" className="linklike" onClick={() => { setOtpSent(false); setOtp(''); setErr(''); }}>← Change number</button>
                : <button type="button" className="linklike" onClick={() => { setErr(''); setMode('email'); }}>← Use email instead</button>}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
