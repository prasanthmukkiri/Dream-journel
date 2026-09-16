import React, { useEffect, useState, useCallback } from 'react';
import { Mail, Sparkles, Handshake, MessageCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { onSocket } from '../lib/socket';
import { timeAgo } from '../components/JournalCard.jsx';
import { fallbackAvatar } from '../utils/avatar';

export default function Messages() {
  const navigate = useNavigate();
  const [convos, setConvos] = useState([]);
  const [requests, setRequests] = useState([]);
  const [matchCount, setMatchCount] = useState(0);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // A failed request must not render as an empty state — telling someone their
  // own data does not exist is worse than admitting the request failed.
  const load = useCallback(async () => {
    setError(false);
    try {
      // Conversations are the screen's reason to exist — if that call fails the
      // screen has failed, so it is not swallowed. Requests and matches are
      // secondary decorations and may degrade quietly.
      const [c, r, m] = await Promise.all([
        api.conversations(),
        api.messageRequests().catch(() => ({ requests: [] })),
        api.matches().catch(() => ({ matches: [] })),
      ]);
      setConvos(c.conversations || []);
      setRequests(r.requests || []);
      // Distinct matched users
      const users = new Set((m.matches || []).map((x) => x.matched_user_id));
      setMatchCount(users.size);
    } catch { setError(true); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Live: a new message or presence change refreshes the list ordering/unread.
  useEffect(() => {
    const offNew = onSocket('dm:new', () => load());
    const offAcc = onSocket('dm:accepted', () => load());
    const offPres = onSocket('presence', ({ userId, online }) =>
      setConvos((cs) => cs.map((c) => (c.other_id === userId ? { ...c, online } : c))));
    return () => { offNew(); offAcc(); offPres(); };
  }, [load]);

  const filtered = convos.filter((c) => c.other_username?.toLowerCase().includes(q.trim().toLowerCase()));
  const openChat = (id, username, avatar) => navigate(`/messages/${id}`, { state: { username, avatar } });

  return (
    <div className="msgs">
      <div className="page-head"><h1 className="page-title">Messages</h1></div>

      <input className="input msg-search" placeholder="Search conversations…" value={q} onChange={(e) => setQ(e.target.value)} />

      {/* Requests + Matches shortcuts */}
      {requests.length > 0 ? (
        <div className="msg-special" onClick={() => navigate('/messages/requests')}>
          <div className="msg-special-ico req"><Mail size={17} strokeWidth={2} /></div>
          <div className="msg-special-body">
            <div className="msg-special-title">Message requests</div>
            <div className="msg-special-sub">{requests.length} pending · tap to review</div>
          </div>
          <span className="msg-badge">{requests.length}</span>
        </div>
      ) : null}

      <div className="msg-special" onClick={() => navigate('/matches')}>
        <div className="msg-special-ico match"><Sparkles size={17} strokeWidth={2} /></div>
        <div className="msg-special-body">
          <div className="msg-special-title">Dream matches</div>
          <div className="msg-special-sub">{matchCount > 0 ? `${matchCount} dreamer${matchCount === 1 ? '' : 's'} matched with you` : 'Find people who dreamt the same'}</div>
        </div>
        <span className="msg-chev">›</span>
      </div>

      <div className="msg-special" onClick={() => navigate('/connections')}>
        <div className="msg-special-ico" style={{ background: 'rgba(34,197,94,.16)' }}><Handshake size={17} strokeWidth={2} /></div>
        <div className="msg-special-body">
          <div className="msg-special-title">Connections</div>
          <div className="msg-special-sub">Your accepted dream connections & requests</div>
        </div>
        <span className="msg-chev">›</span>
      </div>

      {loading ? (
        <div className="state"><div className="spinner" /></div>
      ) : error ? (
        <div className="state"><div style={{ fontSize: 34 }}>😴</div><div>Couldn’t load your messages.</div><button className="btn" onClick={load}>Retry</button></div>
      ) : filtered.length === 0 ? (
        <div className="state">
          <div><MessageCircle size={40} strokeWidth={1.5} /></div>
          <div>No conversations yet.</div>
          <div className="dim" style={{ fontSize: 13 }}>Match with a dreamer or message someone to start.</div>
          <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => navigate('/search')}>Find people</button>
        </div>
      ) : (
        <div className="msg-list">
          {filtered.map((c) => {
            const avatar = c.other_avatar || fallbackAvatar(c.other_username);
            const preview = c.content ? `${c.last_mine ? 'You: ' : ''}${c.content}` : (c.accepted ? 'Say hi 👋' : 'Request sent');
            return (
              <button key={c.other_id} className="msg-row" onClick={() => openChat(c.other_id, c.other_username, c.other_avatar)}>
                <div className="msg-av-wrap">
                  <img className="msg-av" src={avatar} alt="" />
                  {c.online ? <span className="msg-presence" /> : null}
                </div>
                <div className="msg-row-body">
                  <div className="msg-row-top">
                    <span className="msg-name">{c.other_username}</span>
                    <span className="msg-time">{timeAgo(c.created_at)}</span>
                  </div>
                  <div className="msg-row-bot">
                    <span className={'msg-preview' + (c.unread > 0 ? ' unread' : '')}>
                      {c.muted ? '🔕 ' : ''}{preview}
                    </span>
                    {c.unread > 0 ? <span className="msg-badge sm">{c.unread > 9 ? '9+' : c.unread}</span> : null}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
