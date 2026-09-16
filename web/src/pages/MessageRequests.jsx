import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { timeAgo } from '../components/JournalCard.jsx';
import { fallbackAvatar } from '../utils/avatar';

export default function MessageRequests() {
  const navigate = useNavigate();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');

  const load = () => api.messageRequests()
    .then((r) => setRequests(r.requests || []))
    .catch(() => {})
    .finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  const accept = async (uid, username, avatar) => {
    setBusy(uid);
    try { await api.acceptRequest(uid); navigate(`/messages/${uid}`, { state: { username, avatar } }); }
    catch { setBusy(''); }
  };
  const decline = async (uid) => {
    setBusy(uid);
    try { await api.declineRequest(uid); setRequests((rs) => rs.filter((r) => r.from_id !== uid)); }
    finally { setBusy(''); }
  };

  return (
    <div className="msgs">
      <div className="editp-head">
        <button className="ep-back" onClick={() => navigate('/messages')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>Message requests</h1>
        <span style={{ width: 38 }} />
      </div>

      {loading ? (
        <div className="state"><div className="spinner" /></div>
      ) : requests.length === 0 ? (
        <div className="state"><div style={{ fontSize: 40 }}>✉️</div><div>No pending requests.</div></div>
      ) : (
        <div className="msg-list">
          {requests.map((r) => {
            const avatar = r.from_avatar || fallbackAvatar(r.from_username);
            return (
              <div key={r.from_id} className="req-row">
                <img className="msg-av" src={avatar} alt="" />
                <div className="msg-row-body">
                  <div className="msg-name">{r.from_username}</div>
                  <div className="msg-preview">{r.preview || 'wants to message you'} · {timeAgo(r.created_at)}</div>
                </div>
                <div className="req-actions">
                  <button className="btn btn-primary req-accept" disabled={busy === r.from_id} onClick={() => accept(r.from_id, r.from_username, r.from_avatar)}>Accept</button>
                  <button className="btn req-decline" disabled={busy === r.from_id} onClick={() => decline(r.from_id)}>Decline</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
