import React, { useEffect, useState } from 'react';
import { adminApi } from '../adminApi';
import AdminShell from '../AdminShell.jsx';

export default function AdminAudit() {
  const [entries, setEntries] = useState([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const load = (term = '') => { setLoading(true); adminApi.audit(term).then((d) => setEntries(d.entries || [])).catch(() => {}).finally(() => setLoading(false)); };
  useEffect(() => { load(); }, []);
  useEffect(() => { const t = setTimeout(() => load(q), 400); return () => clearTimeout(t); }, [q]);

  return (
    <AdminShell title="Audit Log" subtitle="Every admin action, recorded">
      <div className="adm-card">
        <input className="adm-input" placeholder="Search actions, admins, targets…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Target</th><th>Detail</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={5}><div className="adm-loading"><span className="adm-spin" /></div></td></tr>
              : entries.length === 0 ? <tr><td colSpan={5} className="adm-empty">No audit entries.</td></tr>
              : entries.map((e) => (
                <tr key={e.id}>
                  <td className="adm-dim">{new Date(e.created_at).toLocaleString()}</td>
                  <td>@{e.admin_username}</td>
                  <td><span className="adm-badge">{e.action}</span></td>
                  <td className="adm-dim">{e.target_type || '—'}</td>
                  <td className="adm-dim">{e.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}
