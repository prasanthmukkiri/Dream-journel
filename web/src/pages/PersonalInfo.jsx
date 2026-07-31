import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../auth.jsx';
import { COUNTRIES } from '../lib/countries';

const SEX_OPTIONS = ['Male', 'Female', 'Non-binary', 'Prefer not to say'];

export default function PersonalInfo() {
  const navigate = useNavigate();
  const { setUser: setAuthUser } = useAuth();

  const [dob, setDob] = useState('');
  const [country, setCountry] = useState('');
  const [sex, setSex] = useState('');
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.me().then((r) => {
      const u = r.user || {};
      if (u.dob) setDob(String(u.dob).slice(0, 10));
      if (u.country) setCountry(u.country);
      if (u.sex) setSex(u.sex);
    }).catch(() => {});
  }, []);

  const handleSave = async () => {
    const e = {};
    if (!dob) e.dob = 'Required';
    if (!country) e.country = 'Required';
    if (!sex) e.sex = 'Required';
    if (Object.keys(e).length) { setErrors(e); return; }
    setErrors({}); setLoading(true);
    try {
      const payload = { dob, country, sex };
      const res = await api.updateProfile(payload);
      if (setAuthUser && res.user) setAuthUser((prev) => ({ ...prev, ...res.user }));
      setSaved(true);
      setTimeout(() => navigate('/settings'), 700);
    } catch (err) {
      setErrors({ submit: err.message || 'Could not save. Try again.' });
    } finally { setLoading(false); }
  };

  return (
    <div className="settings">
      <div className="editp-head">
        <button className="ep-back" onClick={() => navigate('/settings')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>Personal Information</h1>
        <button className="btn btn-primary ep-save" onClick={handleSave} disabled={loading}>
          {loading ? <span className="spinner" /> : saved ? '✓' : 'Save'}
        </button>
      </div>

      <div className="editp-body">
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

        {errors.submit ? <div className="auth-err" style={{ marginTop: 16 }}>{errors.submit}</div> : null}
      </div>
    </div>
  );
}
