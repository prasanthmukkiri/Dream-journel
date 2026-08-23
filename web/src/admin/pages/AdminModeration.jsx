import React, { useEffect, useState, useCallback } from 'react';
import { adminApi } from '../adminApi';
import AdminShell from '../AdminShell.jsx';

const STATUSES = ['pending', 'resolved', 'dismissed'];

export default function AdminModeration() {
  const [status, setStatus] = useState('pending');
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [toast, setToast] = useState('');
  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2200); };

  const load = useCallback((s) => {
    setLoading(true);
    adminApi.reports(s, 1).then((d) => setReports(d.reports || [])).catch(() => {}).finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(status); }, [status, load]);

  const act = async (id, fn, okMsg, needBan) => {
    setBusy(id);
    try {
      if (needBan) {
        const perm = window.confirm('OK = Permanent ban, Cancel = 7-day ban');
        const reason = window.prompt('Ban reason:') || 'Policy violation';
        await fn(id, perm ? { type: 'perm', reason } : { type: 'temp', days: 7, reason });
      } else { await fn(id); }
      setReports((r) => r.filter((x) => x.id !== id));
      showToast(okMsg);
    } catch (e) { showToast(e.message || 'Failed'); }
    finally { setBusy(''); }
  };

  return (
    <AdminShell title="Moderation" subtitle="Review reported dreams & comments">
      {toast ? <div className="adm-toast">{toast}</div> : null}
      <div className="adm-tabs">
        {STATUSES.map((s) => <button key={s} className={'adm-tab' + (status === s ? ' active' : '')} onClick={() => setStatus(s)}>{s}</button>)}
      </div>

      {loading ? <div className="adm-loading"><span className="adm-spin" /></div>
      : reports.length === 0 ? <div className="adm-card adm-empty" style={{ padding: 40 }}>Nothing {status}. 🎉</div>
      : (
        <div className="adm-report-list">
          {reports.map((r) => (
            <div className="adm-card adm-report" key={r.id}>
              <div className="adm-report-main">
                <div className="adm-report-head">
                  <span className="adm-badge danger">{r.reason || 'Reported'}</span>
                  <span className="adm-badge">{r.kind}</span>
                  <span className="adm-dim">{new Date(r.created_at).toLocaleString()}</span>
                </div>
                <div className="adm-report-content">
                  {r.kind === 'comment' ? (
                    <p className="adm-report-text">“{r.comment_content}”</p>
                  ) : r.kind === 'dream' ? (
                    <><div className="adm-report-title">{r.dream_title || 'Untitled dream'}</div>{r.transcript ? <p className="adm-report-text">{r.transcript.slice(0, 240)}</p> : null}</>
                  ) : r.evidence ? (
                    /* A DM report carries a snapshot of the exchange, taken when it
                       was reported — the messages themselves may since be deleted. */
                    <><div className="adm-report-title">Reported conversation</div><pre className="adm-report-evidence">{r.evidence}</pre></>
                  ) : (
                    <p className="adm-report-text adm-dim">No content attached — this is a report about the account itself.</p>
                  )}
                </div>
                <div className="adm-report-meta">
                  Reported user: <b>@{r.reported_username}</b> <span className={'adm-badge ' + (r.account_status === 'active' ? 'ok' : 'danger')}>{r.account_status}</span>
                  {r.reporter_username ? <> · by @{r.reporter_username}</> : null}
                </div>
              </div>
              {r.image_url ? <img className="adm-report-thumb" src={r.image_url} alt="" /> : null}
              {status === 'pending' ? (
                <div className="adm-report-actions">
                  <button className="adm-btn" disabled={busy === r.id} onClick={() => act(r.id, adminApi.dismissReport, 'Dismissed')}>Dismiss</button>
                  {/* Only offer content takedown when there is content: a DM or
                      account report has no dream or comment to remove. */}
                  {r.kind === 'comment' ? (
                    <button className="adm-btn adm-btn-warn" disabled={busy === r.id} onClick={() => act(r.id, adminApi.removeComment, 'Comment removed')}>Remove comment</button>
                  ) : r.kind === 'dream' ? (
                    <button className="adm-btn adm-btn-warn" disabled={busy === r.id} onClick={() => act(r.id, adminApi.removeDream, 'Dream removed')}>Remove dream</button>
                  ) : null}
                  <button className="adm-btn adm-btn-danger" disabled={busy === r.id} onClick={() => act(r.id, adminApi.removeAndBan, 'Removed & banned', true)}>
                    {r.kind === 'comment' || r.kind === 'dream' ? 'Remove & ban' : 'Ban user'}
                  </button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </AdminShell>
  );
}
