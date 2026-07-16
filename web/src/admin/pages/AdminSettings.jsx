import React, { useEffect, useState } from 'react';
import { adminApi } from '../adminApi';
import AdminShell from '../AdminShell.jsx';

export default function AdminSettings() {
  const [s, setS] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2200); };

  useEffect(() => { adminApi.settings().then((d) => setS(d.settings || {})).catch(() => {}).finally(() => setLoading(false)); }, []);

  const save = async (patch) => {
    setSaving(true);
    try { const d = await adminApi.updateSettings(patch); setS((p) => ({ ...p, ...d.settings })); showToast('Saved'); }
    catch (e) { showToast(e.message || 'Failed'); }
    finally { setSaving(false); }
  };

  if (loading) return <AdminShell title="App Config"><div className="adm-loading"><span className="adm-spin" /></div></AdminShell>;

  const Toggle = ({ k, label, sub }) => (
    <div className="adm-setrow">
      <div><div className="adm-set-label">{label}</div>{sub ? <div className="adm-mini-sub">{sub}</div> : null}</div>
      <button className={'adm-switch' + (s[k] ? ' on' : '')} onClick={() => save({ [k]: !s[k] })} disabled={saving}><span /></button>
    </div>
  );

  return (
    <AdminShell title="App Config" subtitle="Global app settings">
      {toast ? <div className="adm-toast">{toast}</div> : null}
      <div className="adm-card" style={{ maxWidth: 620 }}>
        <Toggle k="app_enabled" label="App enabled" sub="Master switch — turn the whole app on/off" />
        <Toggle k="maintenance_mode" label="Maintenance mode" sub="Show a maintenance screen to users" />

        <label className="adm-label">Maintenance message</label>
        <textarea className="adm-input adm-textarea" defaultValue={s.maintenance_message || ''} onBlur={(e) => { if (e.target.value !== (s.maintenance_message || '')) save({ maintenance_message: e.target.value }); }} placeholder="We'll be back shortly…" />

        <label className="adm-label">Default daily free AI image limit</label>
        <input className="adm-input" type="number" defaultValue={s.default_ai_daily_limit ?? 3} onBlur={(e) => { const v = parseInt(e.target.value); if (!Number.isNaN(v) && v !== s.default_ai_daily_limit) save({ default_ai_daily_limit: v }); }} />
        <div className="adm-hint">Changes save automatically.</div>
      </div>
    </AdminShell>
  );
}
