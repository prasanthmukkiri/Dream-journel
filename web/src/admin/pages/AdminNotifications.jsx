import React, { useEffect, useState } from 'react';
import { adminApi } from '../adminApi';
import AdminShell from '../AdminShell.jsx';

export default function AdminNotifications() {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [broadcasts, setBroadcasts] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [stats, setStats] = useState(null);
  const [toast, setToast] = useState('');
  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2600); };

  const load = () => {
    adminApi.broadcasts().then((d) => setBroadcasts(d.broadcasts || d.rows || [])).catch(() => {});
    adminApi.pushCampaigns().then((d) => setCampaigns(d.campaigns || [])).catch(() => {});
    adminApi.pushStats().then(setStats).catch(() => {});
  };
  useEffect(() => { load(); }, []);

  const send = async () => {
    if (message.trim().length < 2) { showToast('Write a message first.'); return; }
    if (!window.confirm('Send this announcement to ALL users?')) return;
    setSending(true);
    try { const r = await adminApi.broadcast({ title: title.trim(), message: message.trim() }); showToast('Broadcast sent 📣'); setTitle(''); setMessage(''); load(); }
    catch (e) { showToast(e.message || 'Failed'); }
    finally { setSending(false); }
  };

  const sendCampaign = async (id) => { if (!window.confirm('Send this push campaign now?')) return; try { await adminApi.sendCampaign(id); showToast('Campaign sent'); } catch (e) { showToast(e.message || 'Failed'); } };

  return (
    <AdminShell title="Notifications" subtitle="Broadcast announcements & push campaigns">
      {toast ? <div className="adm-toast">{toast}</div> : null}

      <div className="adm-card">
        <div className="adm-card-head"><h3>📣 New broadcast</h3>{stats ? <span className="adm-card-sub">{stats.audience ?? stats.total ?? ''} reachable</span> : null}</div>
        <label className="adm-label">Title (optional)</label>
        <input className="adm-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Announcement title" maxLength={100} />
        <label className="adm-label">Message</label>
        <textarea className="adm-input adm-textarea" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="What do you want to tell everyone?" maxLength={500} />
        <button className="adm-btn adm-btn-primary" disabled={sending} onClick={send}>{sending ? <span className="adm-spin" /> : 'Send to all users'}</button>
      </div>

      {campaigns.length ? (
        <div className="adm-card">
          <div className="adm-card-head"><h3>Push campaigns</h3></div>
          <div className="adm-mini-list">
            {campaigns.map((c) => (
              <div className="adm-mini-row static" key={c.id}>
                <div className="adm-mini-body"><div className="adm-mini-name">{c.title || c.name}</div><div className="adm-mini-sub">{c.body || c.message || ''}</div></div>
                <button className="adm-btn adm-btn-sm" onClick={() => sendCampaign(c.id)}>Send now</button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="adm-card">
        <div className="adm-card-head"><h3>Recent broadcasts</h3></div>
        <div className="adm-mini-list">
          {broadcasts.length === 0 ? <div className="adm-empty">No broadcasts yet.</div> : broadcasts.map((b) => (
            <div className="adm-mini-row static" key={b.id}><div className="adm-mini-body"><div className="adm-mini-name">{b.title || 'Announcement'}</div><div className="adm-mini-sub">{b.message}</div></div><span className="adm-dim">{b.created_at ? new Date(b.created_at).toLocaleDateString() : ''}</span></div>
          ))}
        </div>
      </div>
    </AdminShell>
  );
}
