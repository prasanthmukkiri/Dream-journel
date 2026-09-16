import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { timeAgo } from '../components/JournalCard.jsx';
import SkeletonList from '../components/Skeleton.jsx';
import { fallbackAvatar } from '../utils/avatar';

export default function Connections() {
  const navigate = useNavigate();
  const [conns, setConns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(false);

  // A failed request must not render as an empty state — telling someone their
  // own data does not exist is worse than admitting the request failed.
  const load = useCallback(() => {
    setLoading(true); setError(false);
    return api.connections()
      .then((d) => setConns(d.connections || []))
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  const respond = async (id, accept) => {
    setBusy(id);
    try { await api.respondConnection(id, accept); setConns((c) => c.filter((x) => x.id !== id || accept)); load(); }
    finally { setBusy(''); }
  };

  return (
    <div className="msgs">
      <div className="editp-head">
        <button className="ep-back" onClick={() => navigate('/messages')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>Connections</h1>
        <span style={{ width: 38 }} />
      </div>

      {loading ? (
        <SkeletonList count={5} label="Loading your connections…" />
      ) : error ? (
        <div className="state"><div style={{ fontSize: 34 }}>😴</div><div>Couldn’t load your connections.</div><button className="btn" onClick={load}>Retry</button></div>
      ) : conns.length === 0 ? (
        <div className="state"><div style={{ fontSize: 40 }}>🤝</div><div>No connections yet.</div><div className="dim" style={{ fontSize: 13 }}>Dream matches you both accept become connections.</div></div>
      ) : (
        <div className="msg-list">
          {conns.map((c) => {
            const avatar = c.other_avatar || fallbackAvatar(c.other_username);
            const pending = c.status === 'pending' && !c.my_accepted;
            return (
              <div key={c.id} className="req-row">
                <img className="msg-av" src={avatar} alt="" onClick={() => navigate(`/u/${c.other_username}`)} style={{ cursor: 'pointer' }} />
                <div className="msg-row-body">
                  <div className="msg-name">{c.other_username}</div>
                  <div className="msg-preview">
                    {c.status === 'accepted' ? 'Connected' : pending ? 'Wants to connect' : 'Awaiting their response'} · {timeAgo(c.created_at)}
                  </div>
                </div>
                {pending ? (
                  <div className="req-actions">
                    <button className="btn btn-primary req-accept" disabled={busy === c.id} onClick={() => respond(c.id, true)}>Accept</button>
                    <button className="btn req-decline" disabled={busy === c.id} onClick={() => respond(c.id, false)}>Decline</button>
                  </div>
                ) : c.status === 'accepted' ? (
                  <button className="btn btn-primary req-accept" onClick={() => navigate(`/messages/${c.other_id}`, { state: { username: c.other_username, avatar: c.other_avatar } })}>Message</button>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
