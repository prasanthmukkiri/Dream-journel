import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../auth.jsx';
import { COUNTRIES } from '../lib/countries';

const SEX_OPTIONS = ['Male', 'Female', 'Non-binary', 'Prefer not to say'];
const toCm = (v, u) => (u === 'cm' ? parseFloat(v) : parseFloat(v) * 30.48);
const toKg = (v, u) => (u === 'kg' ? parseFloat(v) : parseFloat(v) * 0.453592);

export default function PersonalInfo() {
  const navigate = useNavigate();
  const { setUser: setAuthUser } = useAuth();

  const [dob, setDob] = useState('');
  const [country, setCountry] = useState('');
  const [sex, setSex] = useState('');
  const [height, setHeight] = useState('');
  const [heightUnit, setHeightUnit] = useState('cm');
  const [weight, setWeight] = useState('');
  const [weightUnit, setWeightUnit] = useState('kg');
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.me().then((r) => {
      const u = r.user || {};
      if (u.dob) setDob(String(u.dob).slice(0, 10));
      if (u.country) setCountry(u.country);
      if (u.sex) setSex(u.sex);
      if (u.height_cm) setHeight(String(Math.round(Number(u.height_cm))));
      if (u.weight_kg) setWeight(String(Math.round(Number(u.weight_kg))));
    }).catch(() => {});
  }, []);

  const handleSave = async () => {
    const e = {};
    if (!dob) e.dob = 'Required';
    if (!country) e.country = 'Required';
    if (!sex) e.sex = 'Required';
    if (!height) e.height = 'Required';
    if (!weight) e.weight = 'Required';
    if (Object.keys(e).length) { setErrors(e); return; }
    setErrors({}); setLoading(true);
    try {
      const payload = { dob, country, sex, heightCm: toCm(height, heightUnit), weightKg: toKg(weight, weightUnit) };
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

        <div className="hw-row">
          <div className="hw-col">
            <label className="label">Height</label>
            <div className="input-row">
              <input className={'input' + (errors.height ? ' input-err' : '')} inputMode="decimal" placeholder="e.g. 170" value={height} onChange={(e) => setHeight(e.target.value.replace(/[^\d.]/g, ''))} />
              <div className="unit-toggle">
                {['cm', 'ft'].map((u) => <button type="button" key={u} className={'unit' + (heightUnit === u ? ' unit-on' : '')} onClick={() => setHeightUnit(u)}>{u}</button>)}
              </div>
            </div>
            {errors.height ? <div className="field-err">{errors.height}</div> : null}
          </div>
          <div className="hw-col">
            <label className="label">Weight</label>
            <div className="input-row">
              <input className={'input' + (errors.weight ? ' input-err' : '')} inputMode="decimal" placeholder="e.g. 65" value={weight} onChange={(e) => setWeight(e.target.value.replace(/[^\d.]/g, ''))} />
              <div className="unit-toggle">
                {['kg', 'lb'].map((u) => <button type="button" key={u} className={'unit' + (weightUnit === u ? ' unit-on' : '')} onClick={() => setWeightUnit(u)}>{u}</button>)}
              </div>
            </div>
            {errors.weight ? <div className="field-err">{errors.weight}</div> : null}
          </div>
        </div>

        {errors.submit ? <div className="auth-err" style={{ marginTop: 16 }}>{errors.submit}</div> : null}
      </div>
    </div>
  );
}
