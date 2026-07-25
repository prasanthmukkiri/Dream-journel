import React, { useState, useRef, useCallback } from 'react';
import { useNavigate, Navigate, Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { api } from '../lib/api';
import { COUNTRIES } from '../lib/countries';
import GoogleButton from '../components/GoogleButton.jsx';

const SEX_OPTIONS = ['Male', 'Female', 'Non-binary', 'Prefer not to say'];

export default function Register() {
  const { user, register, loginWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);

  // Step 1 — basic information
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailOtp, setEmailOtp] = useState('');
  const [emailVerified, setEmailVerified] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [phoneCode, setPhoneCode] = useState('+91');
  const [phone, setPhone] = useState('');

  // Step 2 — profile details
  const [username, setUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState('idle'); // idle|checking|available|taken
  const usernameTimer = useRef(null);
  const [dob, setDob] = useState('');
  const [country, setCountry] = useState('');
  const [sex, setSex] = useState('');
  const [height, setHeight] = useState('');
  const [heightUnit, setHeightUnit] = useState('cm');
  const [weight, setWeight] = useState('');
  const [weightUnit, setWeightUnit] = useState('kg');

  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});

  if (user) return <Navigate to="/" replace />;

  // ── Username availability (debounced, mirrors mobile) ──────────────────────
  const handleUsernameChange = (val) => {
    const clean = val.toLowerCase().replace(/[^a-z0-9_]/g, '');
    setUsername(clean);
    setErrors((e) => ({ ...e, username: null }));
    if (usernameTimer.current) clearTimeout(usernameTimer.current);
    if (clean.length < 3) { setUsernameStatus('idle'); return; }
    setUsernameStatus('checking');
    usernameTimer.current = setTimeout(async () => {
      try {
        const data = await api.checkUsername(clean);
        setUsernameStatus(data.available ? 'available' : 'taken');
        if (!data.available) setErrors((e) => ({ ...e, username: data.reason || 'Username already taken' }));
      } catch { setUsernameStatus('idle'); }
    }, 500);
  };

  // ── Email OTP ──────────────────────────────────────────────────────────────
  const handleSendEmailOtp = async () => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { setErrors((e) => ({ ...e, email: 'Enter a valid email' })); return; }
    setLoading(true);
    try {
      const data = await api.sendEmailOtp(email.trim().toLowerCase());
      if (data?.devOtp) setEmailOtp(String(data.devOtp));
      setEmailOtpSent(true);
      setErrors((e) => ({ ...e, email: null }));
    } catch (err) { setErrors((e) => ({ ...e, email: err.message || 'Failed to send OTP' })); }
    finally { setLoading(false); }
  };

  const handleVerifyEmailOtp = async () => {
    if (emailOtp.length !== 6) { setErrors((e) => ({ ...e, emailOtp: 'Enter the 6-digit code' })); return; }
    setLoading(true);
    try {
      await api.verifyEmailOtp(email.trim().toLowerCase(), emailOtp);
      setEmailVerified(true);
      setErrors((e) => ({ ...e, emailOtp: null }));
    } catch (err) { setErrors((e) => ({ ...e, emailOtp: err.message || 'Invalid OTP' })); }
    finally { setLoading(false); }
  };

  // ── Step 1 → Step 2 ────────────────────────────────────────────────────────
  const goStep2 = (e) => {
    e.preventDefault();
    const errs = {};
    if (!fullName.trim()) errs.fullName = 'Required';
    if (!emailVerified) errs.email = 'Please verify your email';
    if (password.length < 8) errs.password = 'Minimum 8 characters';
    if (password !== confirmPass) errs.confirmPass = 'Passwords do not match';
    if (Object.keys(errs).length) { setErrors(errs); return; }
    setErrors({});
    setStep(2);
  };

  // ── Final submit ───────────────────────────────────────────────────────────
  const handleRegister = async (e) => {
    e.preventDefault();
    const errs = {};
    if (username.trim().length < 3) errs.username = 'Required';
    if (usernameStatus === 'taken') errs.username = 'Username already taken';
    if (!dob) errs.dob = 'Required';
    if (!country) errs.country = 'Required';
    if (!sex) errs.sex = 'Required';
    if (!height) errs.height = 'Required';
    if (!weight) errs.weight = 'Required';
    if (Object.keys(errs).length) { setErrors(errs); return; }

    setLoading(true);
    try {
      const heightCm = heightUnit === 'cm' ? parseFloat(height) : parseFloat(height) * 30.48;
      const weightKg = weightUnit === 'kg' ? parseFloat(weight) : parseFloat(weight) * 0.453592;
      await register({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
        phone: phone.trim() ? `${phoneCode}${phone.trim()}` : '',
        username: username.trim().toLowerCase(),
        dob, // input[type=date] already gives YYYY-MM-DD
        country,
        sex,
        heightCm,
        weightKg,
      });
      navigate('/onboarding'); // new account → pick interests to seed the feed
    } catch (err) {
      setErrors({ submit: err.message || 'Registration failed. Try again.' });
    } finally { setLoading(false); }
  };

  const onGoogle = useCallback(async (credential) => {
    setErrors({}); setLoading(true);
    try {
      const d = await loginWithGoogle(credential);
      // Only send brand-new Google users through onboarding; returning ones go home.
      navigate(d?.alreadyExists ? '/' : '/onboarding');
    }
    catch (e2) { setErrors({ submit: e2.message || 'Google sign-up failed.' }); }
    finally { setLoading(false); }
  }, [loginWithGoogle, navigate]);

  const onGoogleError = useCallback((e2) => {
    setErrors({ submit: e2?.message || 'Google sign-up is unavailable right now.' });
  }, []);

  return (
    <div className="auth">
      <div className="auth-hero">
        <div className="halo" />
        <div className="brand-word" style={{ fontSize: 22, marginBottom: 26 }}>Hallune</div>
        <h1>Your dreams<br />deserve an audience.</h1>
        <p>Create your account to record dreams, bring them to life with AI, and find the people who dreamt the same thing.</p>
      </div>

      <div className="auth-panel auth-panel-scroll">
        <div className="auth-card auth-card-wide">
          {/* Header + progress */}
          <div className="reg-head">
            <h2>{step === 1 ? 'Create your account' : 'Almost done'}</h2>
            <span className="reg-step">Step {step} of 2</span>
          </div>
          <div className="reg-track"><div className="reg-fill" style={{ width: `${step * 50}%` }} /></div>

          {step === 1 ? (
            <form onSubmit={goStep2} noValidate>
              <div className="step-label">BASIC INFORMATION</div>

              <label className="label">Full name</label>
              <input className={'input' + (errors.fullName ? ' input-err' : '')} autoComplete="name" placeholder="Your full name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
              {errors.fullName ? <div className="field-err">{errors.fullName}</div> : null}

              <label className="label">Email address</label>
              <div className="input-row">
                <input
                  className={'input' + (errors.email ? ' input-err' : '')}
                  type="email" autoComplete="email" placeholder="you@email.com"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setEmailVerified(false); setEmailOtpSent(false); }}
                  disabled={emailVerified}
                />
                {emailVerified ? (
                  <span className="verified">✓ Verified</span>
                ) : (
                  <button type="button" className="mini-btn" onClick={handleSendEmailOtp} disabled={loading}>
                    {emailOtpSent ? 'Resend' : 'Send OTP'}
                  </button>
                )}
              </div>
              {errors.email ? <div className="field-err">{errors.email}</div> : null}

              {emailOtpSent && !emailVerified ? (
                <>
                  <label className="label">Email OTP</label>
                  <div className="input-row">
                    <input
                      className={'input' + (errors.emailOtp ? ' input-err' : '')}
                      inputMode="numeric" maxLength={6} placeholder="6-digit code"
                      value={emailOtp}
                      onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    />
                    <button type="button" className="mini-btn" onClick={handleVerifyEmailOtp} disabled={loading}>Verify</button>
                  </div>
                  {errors.emailOtp ? <div className="field-err">{errors.emailOtp}</div> : null}
                </>
              ) : null}

              <label className="label">Password</label>
              <div className="input-row">
                <input className={'input' + (errors.password ? ' input-err' : '')} type={showPass ? 'text' : 'password'} autoComplete="new-password" placeholder="Min. 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} />
                <button type="button" className="mini-btn ghost" onClick={() => setShowPass((v) => !v)}>{showPass ? 'Hide' : 'Show'}</button>
              </div>
              {errors.password ? <div className="field-err">{errors.password}</div> : null}

              <label className="label">Confirm password</label>
              <input className={'input' + (errors.confirmPass ? ' input-err' : '')} type={showPass ? 'text' : 'password'} autoComplete="new-password" placeholder="Re-enter password" value={confirmPass} onChange={(e) => setConfirmPass(e.target.value)} />
              {errors.confirmPass ? <div className="field-err">{errors.confirmPass}</div> : null}

              <label className="label">Mobile number <span className="label-opt">(optional)</span></label>
              <div className="phone-row">
                <select className="input select code-select" value={phoneCode} onChange={(e) => setPhoneCode(e.target.value)}>
                  {COUNTRIES.map((c) => (
                    <option key={c.name + c.phone} value={c.phone}>{c.flag} {c.phone}</option>
                  ))}
                </select>
                <input className={'input' + (errors.phone ? ' input-err' : '')} inputMode="tel" placeholder="Mobile number" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, ''))} />
              </div>
              {errors.phone ? <div className="field-err">{errors.phone}</div> : null}

              <button className="btn btn-primary btn-block btn-lg" style={{ marginTop: 22 }} disabled={loading}>
                {loading ? <span className="spinner" /> : 'Continue →'}
              </button>

              <div className="auth-divider">OR</div>
              <div className="gbtn-wrap">
                <GoogleButton onCredential={onGoogle} onError={onGoogleError} width={400} />
              </div>

              <div className="auth-switch">Already have an account? <Link to="/login">Sign in</Link></div>
            </form>
          ) : (
            <form onSubmit={handleRegister} noValidate>
              <div className="step-label">PROFILE DETAILS</div>

              <label className="label">Username</label>
              <div className={'input-row uname' + (usernameStatus === 'available' ? ' ok' : '') + (errors.username ? ' bad' : '')}>
                <span className="at">@</span>
                <input className="input bare" autoComplete="off" placeholder="choose_a_username" value={username} onChange={(e) => handleUsernameChange(e.target.value)} />
                {usernameStatus === 'checking' ? <span className="uname-status dim">…</span> : null}
                {usernameStatus === 'available' ? <span className="uname-status good">✓</span> : null}
                {usernameStatus === 'taken' ? <span className="uname-status bad">✕</span> : null}
              </div>
              {usernameStatus === 'available' ? <div className="field-ok">Username available</div> : null}
              {errors.username ? <div className="field-err">{errors.username}</div> : null}

              <label className="label">Date of birth</label>
              <input className={'input' + (errors.dob ? ' input-err' : '')} type="date" value={dob} max={new Date().toISOString().slice(0, 10)} min="1920-01-01" onChange={(e) => setDob(e.target.value)} />
              {errors.dob ? <div className="field-err">{errors.dob}</div> : null}

              <label className="label">Country</label>
              <select className={'input select' + (errors.country ? ' input-err' : '')} value={country} onChange={(e) => setCountry(e.target.value)}>
                <option value="">Select your country</option>
                {COUNTRIES.map((c) => (
                  <option key={c.name} value={c.name}>{c.flag} {c.name}</option>
                ))}
              </select>
              {errors.country ? <div className="field-err">{errors.country}</div> : null}

              <label className="label">Sex</label>
              <div className="pills">
                {SEX_OPTIONS.map((o) => (
                  <button type="button" key={o} className={'pill' + (sex === o ? ' pill-on' : '')} onClick={() => setSex(o)}>{o}</button>
                ))}
              </div>
              {errors.sex ? <div className="field-err">{errors.sex}</div> : null}

              <div className="hw-row">
                <div className="hw-col">
                  <label className="label">Height</label>
                  <div className="input-row">
                    <input className={'input' + (errors.height ? ' input-err' : '')} inputMode="decimal" placeholder="e.g. 170" value={height} onChange={(e) => setHeight(e.target.value.replace(/[^\d.]/g, ''))} />
                    <div className="unit-toggle">
                      {['cm', 'ft'].map((u) => (
                        <button type="button" key={u} className={'unit' + (heightUnit === u ? ' unit-on' : '')} onClick={() => setHeightUnit(u)}>{u}</button>
                      ))}
                    </div>
                  </div>
                  {errors.height ? <div className="field-err">{errors.height}</div> : null}
                </div>
                <div className="hw-col">
                  <label className="label">Weight</label>
                  <div className="input-row">
                    <input className={'input' + (errors.weight ? ' input-err' : '')} inputMode="decimal" placeholder="e.g. 65" value={weight} onChange={(e) => setWeight(e.target.value.replace(/[^\d.]/g, ''))} />
                    <div className="unit-toggle">
                      {['kg', 'lb'].map((u) => (
                        <button type="button" key={u} className={'unit' + (weightUnit === u ? ' unit-on' : '')} onClick={() => setWeightUnit(u)}>{u}</button>
                      ))}
                    </div>
                  </div>
                  {errors.weight ? <div className="field-err">{errors.weight}</div> : null}
                </div>
              </div>

              {errors.submit ? <div className="auth-err">{errors.submit}</div> : null}

              <button className="btn btn-primary btn-block btn-lg" style={{ marginTop: 22 }} disabled={loading}>
                {loading ? <span className="spinner" /> : '✨ Create account'}
              </button>

              <div className="auth-switch">
                <button type="button" className="linklike" onClick={() => { setErrors({}); setStep(1); }}>← Back</button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
