import React, { useEffect, useState } from 'react';
import { adminApi } from '../adminApi';
import AdminShell from '../AdminShell.jsx';

const NEXT = { open: 'in_progress', in_progress: 'resolved', resolved: 'open' };

export default function AdminSupport() {
  const [bugs, setBugs] = useState([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2200); };

  const load = () => adminApi.bugs(filter).then((d) => setBugs(d.bugs || [])).catch(() => {}).finally(() => setLoading(false));
  useEffect(() => { setLoading(true); load(); /* eslint-disable-next-line */ }, [filter]);

  const cycle = async (b) => { const status = NEXT[b.status] || 'open'; try { await adminApi.updateBug(b.id, status); load(); showToast(`Marked ${status}`); } catch (e) { showToast(e.message || 'Failed'); } };

  return (
    <AdminShell title="Support & Bugs" subtitle="User-reported bugs & feature requests">
      {toast ? <div className="adm-toast">{toast}</div> : null}
      <div className="adm-tabs">
        {['', 'open', 'in_progress', 'resolved'].map((s) => <button key={s || 'all'} className={'adm-tab' + (filter === s ? ' active' : '')} onClick={() => setFilter(s)}>{s || 'all'}</button>)}
      </div>
      {loading ? <div className="adm-loading"><span className="adm-spin" /></div>
      : bugs.length === 0 ? <div className="adm-card adm-empty" style={{ padding: 40 }}>No reports.</div>
      : (
        <div className="adm-report-list">
          {bugs.map((b) => (
            <div className="adm-card adm-report" key={b.id}>
              <div className="adm-report-main">
                <div className="adm-report-head"><span className={'adm-badge ' + (b.status === 'resolved' ? 'ok' : b.status === 'in_progress' ? 'warn' : 'danger')}>{b.status}</span><span className="adm-dim">{new Date(b.created_at).toLocaleString()}</span></div>
                <div className="adm-report-title">{b.title}</div>
                <p className="adm-report-text">{b.description}</p>
                <div className="adm-report-meta">by @{b.username || 'unknown'}</div>
              </div>
              <div className="adm-report-actions"><button className="adm-btn" onClick={() => cycle(b)}>Advance status →</button></div>
            </div>
          ))}
        </div>
      )}
    </AdminShell>
  );
}
