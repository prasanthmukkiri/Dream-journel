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
  const [config, setConfig] = useState(null); // { enabled, hour, minute, rotation }
  const [toast, setToast] = useState('');
  // New push-campaign form
  const [cTitle, setCTitle] = useState('');
  const [cBody, setCBody] = useState('');
  const [cLink, setCLink] = useState('');
  const [creating, setCreating] = useState(false);
  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2600); };

  const load = () => {
    adminApi.broadcasts().then((d) => setBroadcasts(d.broadcasts || d.rows || [])).catch(() => {});
    adminApi.pushCampaigns().then((d) => setCampaigns(d.campaigns || [])).catch(() => {});
    adminApi.pushStats().then(setStats).catch(() => {});
    adminApi.pushConfig().then((d) => setConfig(d.config || null)).catch(() => {});
  };
  useEffect(() => { load(); }, []);

  const send = async () => {
    if (message.trim().length < 2) { showToast('Write a message first.'); return; }
    if (!window.confirm('Send this announcement to ALL users?')) return;
    setSending(true);
    try { await adminApi.broadcast({ title: title.trim(), message: message.trim() }); showToast('Broadcast sent 📣'); setTitle(''); setMessage(''); load(); }
    catch (e) { showToast(e.message || 'Failed'); }
    finally { setSending(false); }
  };

  const createCampaign = async () => {
    if (cTitle.trim().length < 1 || cBody.trim().length < 1) { showToast('Title and message are required.'); return; }
    setCreating(true);
    try {
      await adminApi.createCampaign({ title: cTitle.trim(), body: cBody.trim(), deep_link: cLink.trim() || undefined });
      showToast('Campaign added'); setCTitle(''); setCBody(''); setCLink(''); load();
    } catch (e) { showToast(e.message || 'Failed'); }
    finally { setCreating(false); }
  };

  const sendCampaign = async (id) => { if (!window.confirm('Send this push campaign now?')) return; try { const r = await adminApi.sendCampaign(id); showToast(`Sent to ${r.success ?? 0}/${r.recipients ?? 0} devices`); load(); } catch (e) { showToast(e.message || 'Failed'); } };
  const delCampaign = async (id, name) => { if (!window.confirm(`Delete campaign “${name}”?`)) return; try { await adminApi.deleteCampaign(id); showToast('Deleted'); load(); } catch (e) { showToast(e.message || 'Failed'); } };

  // Optimistic schedule update — the daily auto-send config (enable / time / rotation).
  const saveConfig = async (patch) => {
    setConfig((c) => ({ ...(c || {}), ...patch }));
    try { await adminApi.updatePushConfig(patch); } catch (e) { showToast(e.message || 'Could not save'); load(); }
  };
  const clampInt = (v, min, max) => { const n = parseInt(v, 10); return Number.isNaN(n) ? min : Math.max(min, Math.min(max, n)); };
  const hh = (h, m) => `${String(h ?? 0).padStart(2, '0')}:${String(m ?? 0).padStart(2, '0')}`;

  return (
    <AdminShell title="Notifications" subtitle="Broadcasts, push campaigns & the daily reminder">
      {toast ? <div className="adm-toast">{toast}</div> : null}

      {/* One-off broadcast */}
      <div className="adm-card">
        <div className="adm-card-head"><h3>📣 New broadcast</h3>{stats ? <span className="adm-card-sub">{stats.audience ?? stats.total ?? 0} reachable</span> : null}</div>
        <label className="adm-label">Title (optional)</label>
        <input className="adm-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Announcement title" maxLength={100} />
        <label className="adm-label">Message</label>
        <textarea className="adm-input adm-textarea" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="What do you want to tell everyone?" maxLength={500} />
        <button className="adm-btn adm-btn-primary" disabled={sending} onClick={send}>{sending ? <span className="adm-spin" /> : 'Send to all users'}</button>
      </div>

      {/* Daily reminder schedule */}
      <div className="adm-card">
        <div className="adm-card-head">
          <h3>⏰ Daily reminder</h3>
          {config ? <span className="adm-card-sub">{config.enabled ? `Auto-sends ${hh(config.hour, config.minute)} IST` : 'Off'}</span> : null}
        </div>
        {!config ? <div className="adm-empty">Loading…</div> : (
          <>
            <label className="adm-row-between" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '4px 0 14px' }}>
              <span>
                <span className="adm-mini-name">Enable daily auto-send</span>
                <span className="adm-mini-sub" style={{ display: 'block' }}>One rotating campaign sent to all opted-in users, once a day</span>
              </span>
              <input type="checkbox" checked={!!config.enabled} onChange={(e) => saveConfig({ enabled: e.target.checked })} style={{ width: 20, height: 20 }} />
            </label>
            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div>
                <label className="adm-label">Hour (0–23)</label>
                <input className="adm-input" type="number" min={0} max={23} value={config.hour ?? 0} style={{ width: 90 }}
                  onChange={(e) => saveConfig({ hour: clampInt(e.target.value, 0, 23) })} />
              </div>
              <div>
                <label className="adm-label">Minute (0–59)</label>
                <input className="adm-input" type="number" min={0} max={59} value={config.minute ?? 0} style={{ width: 90 }}
                  onChange={(e) => saveConfig({ minute: clampInt(e.target.value, 0, 59) })} />
              </div>
              <div>
                <label className="adm-label">Rotation</label>
                <select className="adm-input" value={config.rotation || 'sequential'} style={{ width: 150 }}
                  onChange={(e) => saveConfig({ rotation: e.target.value })}>
                  <option value="sequential">Sequential</option>
                  <option value="random">Random</option>
                </select>
              </div>
              <div style={{ paddingBottom: 8 }}><span className="adm-dim">Sends at <strong>{hh(config.hour, config.minute)}</strong> IST daily</span></div>
            </div>
            {!campaigns.length ? <div className="adm-dim" style={{ marginTop: 12 }}>Add at least one campaign below for the daily reminder to have something to send.</div> : null}
          </>
        )}
      </div>

      {/* Create a campaign (the messages the daily reminder rotates through, also sendable now) */}
      <div className="adm-card">
        <div className="adm-card-head"><h3>➕ New push campaign</h3></div>
        <label className="adm-label">Title</label>
        <input className="adm-input" value={cTitle} onChange={(e) => setCTitle(e.target.value)} placeholder="e.g. Did you dream last night?" maxLength={120} />
        <label className="adm-label">Message</label>
        <textarea className="adm-input adm-textarea" value={cBody} onChange={(e) => setCBody(e.target.value)} placeholder="Short body shown in the notification…" maxLength={240} />
        <label className="adm-label">Deep link (optional)</label>
        <input className="adm-input" value={cLink} onChange={(e) => setCLink(e.target.value)} placeholder="e.g. /create  (where tapping the push opens)" maxLength={200} />
        <button className="adm-btn adm-btn-primary" disabled={creating} onClick={createCampaign}>{creating ? <span className="adm-spin" /> : 'Add campaign'}</button>
      </div>

      {/* Campaigns list */}
      <div className="adm-card">
        <div className="adm-card-head"><h3>Push campaigns</h3><span className="adm-card-sub">{campaigns.length}</span></div>
        <div className="adm-mini-list">
          {campaigns.length === 0 ? <div className="adm-empty">No campaigns yet — add one above.</div> : campaigns.map((c) => (
            <div className="adm-mini-row static" key={c.id}>
              <div className="adm-mini-body">
                <div className="adm-mini-name">{c.title || c.name}</div>
                <div className="adm-mini-sub">{c.body || c.message || ''}{typeof c.send_count === 'number' ? ` · sent ${c.send_count}×` : ''}</div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="adm-btn adm-btn-sm" onClick={() => sendCampaign(c.id)}>Send now</button>
                <button className="adm-btn adm-btn-sm adm-btn-danger" onClick={() => delCampaign(c.id, c.title || c.name)}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* History */}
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
