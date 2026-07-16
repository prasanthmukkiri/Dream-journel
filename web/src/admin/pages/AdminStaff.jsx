import React, { useEffect, useState } from 'react';
import { adminApi } from '../adminApi';
import { useAdmin } from '../AdminAuth.jsx';
import AdminShell from '../AdminShell.jsx';

export default function AdminStaff() {
  const { isSuper } = useAdmin();
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ fullName: '', username: '', email: '', password: '', role: 'support' });
  const [toast, setToast] = useState('');
  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2400); };

  const load = () => adminApi.staff().then((d) => setStaff(d.staff || [])).catch(() => {}).finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  const create = async () => {
    if (!form.username || !form.email || form.password.length < 8) { showToast('Fill all fields (password 8+).'); return; }
    try { await adminApi.createStaff(form); showToast(`${form.role === 'support' ? 'Support agent' : 'Manager'} added`); setForm({ fullName: '', username: '', email: '', password: '', role: 'support' }); setCreating(false); load(); }
    catch (e) { showToast(e.message || 'Failed'); }
  };
  const toggleActive = async (s) => { try { await adminApi.updateStaff(s.id, { is_active: !s.is_active }); load(); } catch (e) { showToast(e.message || 'Failed'); } };
  const remove = async (s) => { if (!window.confirm(`Remove @${s.username} from staff?`)) return; try { await adminApi.deleteStaff(s.id); showToast('Removed'); load(); } catch (e) { showToast(e.message || 'Failed'); } };

  return (
    <AdminShell title="Admin Roles" subtitle="Manage staff & admin accounts">
      {toast ? <div className="adm-toast">{toast}</div> : null}
      <div className="adm-card">
        <div className="adm-card-head"><h3>Staff members</h3>{isSuper ? <button className="adm-btn adm-btn-primary adm-btn-sm" onClick={() => setCreating((v) => !v)}>{creating ? 'Cancel' : '＋ Add staff'}</button> : null}</div>

        {creating ? (
          <div className="adm-inline-form">
            <div className="adm-seg" style={{ width: '100%' }}>
              <button className={form.role === 'support' ? 'on' : ''} onClick={() => setForm({ ...form, role: 'support' })}>🎧 Support agent</button>
              <button className={form.role === 'manager' ? 'on' : ''} onClick={() => setForm({ ...form, role: 'manager' })}>🛡️ Manager</button>
            </div>
            <div className="adm-hint" style={{ width: '100%', marginTop: 0 }}>
              {form.role === 'support'
                ? 'Support agents sign in on the normal login and land in a focused console: Support Inbox + Bug Reports only.'
                : 'Managers get the management console (users, moderation, analytics).'}
            </div>
            <input className="adm-input" placeholder="Full name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
            <input className="adm-input" placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
            <input className="adm-input" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <input className="adm-input" type="password" placeholder="Password (8+)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            <button className="adm-btn adm-btn-primary" onClick={create}>Create</button>
          </div>
        ) : null}

        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>Member</th><th>Email</th><th>Role</th><th>Status</th><th>Last login</th>{isSuper ? <th></th> : null}</tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={6}><div className="adm-loading"><span className="adm-spin" /></div></td></tr>
              : staff.map((s) => (
                <tr key={s.id}>
                  <td>{s.full_name || s.username} <span className="adm-mini-sub">@{s.username}</span></td>
                  <td className="adm-dim">{s.email}</td>
                  <td><span className={'adm-badge ' + (s.role === 'superadmin' ? 'gold' : 'ok')}>{s.role}</span></td>
                  <td><span className={'adm-badge ' + (s.is_active ? 'ok' : 'danger')}>{s.is_active ? 'active' : 'disabled'}</span></td>
                  <td className="adm-dim">{s.last_login_at ? new Date(s.last_login_at).toLocaleDateString() : 'never'}</td>
                  {isSuper ? <td>{s.role !== 'superadmin' ? (<><button className="adm-btn adm-btn-sm" onClick={() => toggleActive(s)}>{s.is_active ? 'Disable' : 'Enable'}</button> <button className="adm-btn adm-btn-sm adm-btn-danger" onClick={() => remove(s)}>Remove</button></>) : null}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}
