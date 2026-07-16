import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { api } from '../lib/api';
import { onSocket, emitSocket } from '../lib/socket';

const timeShort = (d) => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export default function Chat() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [online, setOnline] = useState(false);
  const [typing, setTyping] = useState(false);
  const [menu, setMenu] = useState(false);
  const [muted, setMuted] = useState(false);
  const [toast, setToast] = useState('');
  const [peer, setPeer] = useState({ username: location.state?.username || '', avatar: location.state?.avatar || '' });

  const endRef = useRef(null);
  const typingTimer = useRef(null);
  const lastTypingSent = useRef(0);

  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2000); };
  const scrollToEnd = () => endRef.current?.scrollIntoView({ block: 'end' });

  const load = useCallback(async () => {
    try {
      const d = await api.messagesWith(id);
      setMessages(d.messages || []);
      // Pull peer name from conversations if we didn't get it via navigation state.
      if (!peer.username) {
        const c = await api.conversations().catch(() => ({ conversations: [] }));
        const found = (c.conversations || []).find((x) => x.other_id === id);
        if (found) { setPeer({ username: found.other_username, avatar: found.other_avatar }); setMuted(!!found.muted); setOnline(!!found.online); }
      }
      api.markRead(id).catch(() => {});
      emitSocket('dm:read', { peer: id });
    } catch { /* ignore */ }
    finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { scrollToEnd(); }, [messages, typing]);

  // Initial presence
  useEffect(() => { emitSocket('presence:get', { userId: id }, (r) => r && setOnline(!!r.online)); }, [id]);

  // Live events scoped to this peer
  useEffect(() => {
    const offNew = onSocket('dm:new', (m) => {
      if (m.sender_id !== id) return;
      setMessages((ms) => [...ms, { id: m.id, content: m.content, created_at: m.created_at, is_mine: false }]);
      api.markRead(id).catch(() => {});
      emitSocket('dm:read', { peer: id });
    });
    const offDel = onSocket('dm:deleted', (m) => {
      if (m.from !== id) return;
      setMessages((ms) => ms.filter((x) => x.id !== m.id));
    });
    const offTyping = onSocket('dm:typing', (m) => {
      if (m.from !== id) return;
      setTyping(true);
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(false), 2500);
    });
    const offPres = onSocket('presence', (m) => { if (m.userId === id) setOnline(!!m.online); });
    return () => { offNew(); offDel(); offTyping(); offPres(); clearTimeout(typingTimer.current); };
  }, [id]);

  const onType = (v) => {
    setText(v);
    const now = Date.now();
    if (now - lastTypingSent.current > 1200) { emitSocket('dm:typing', { to: id }); lastTypingSent.current = now; }
  };

  const send = async () => {
    const content = text.trim();
    if (!content || sending) return;
    setSending(true);
    const temp = { id: `tmp-${Date.now()}`, content, created_at: new Date().toISOString(), is_mine: true, pending: true };
    setMessages((ms) => [...ms, temp]);
    setText('');
    try {
      const r = await api.sendMessage(id, content);
      setMessages((ms) => ms.map((m) => (m.id === temp.id ? { ...r.message, is_mine: true } : m)));
    } catch (e) {
      setMessages((ms) => ms.filter((m) => m.id !== temp.id));
      showToast(e.message || 'Could not send.');
      setText(content);
    } finally { setSending(false); }
  };

  const unsend = async (m) => {
    if (!m.is_mine || m.pending) return;
    const prev = messages;
    setMessages((ms) => ms.filter((x) => x.id !== m.id));
    try { await api.deleteMessage(id, m.id); } catch { setMessages(prev); showToast('Could not unsend.'); }
  };

  const toggleMute = async () => {
    setMenu(false);
    try { const r = await api.muteConversation(id, !muted); setMuted(r.muted); showToast(r.muted ? 'Muted' : 'Unmuted'); }
    catch { showToast('Failed'); }
  };
  const clearChat = async () => {
    setMenu(false);
    try { await api.clearChat(id); setMessages([]); showToast('Chat cleared'); } catch { showToast('Failed'); }
  };
  const deleteConversation = async () => {
    setMenu(false);
    try { await api.clearChat(id, true); navigate('/messages'); } catch { showToast('Failed'); }
  };
  const block = async () => {
    setMenu(false);
    try { await api.blockUser(id); showToast('User blocked'); setTimeout(() => navigate('/messages'), 800); }
    catch { showToast('Failed'); }
  };
  const report = async () => {
    setMenu(false);
    const reason = window.prompt('Report this user — reason:');
    if (!reason) return;
    try { await api.reportUser(id, reason); showToast('Report sent'); } catch { showToast('Failed'); }
  };

  const avatar = peer.avatar || `https://api.dicebear.com/7.x/thumbs/png?seed=${peer.username || id}`;

  return (
    <div className="chat">
      {toast ? <div className="pf-toast">{toast}</div> : null}

      <div className="chat-head">
        <button className="ep-back" onClick={() => navigate('/messages')}>‹</button>
        <img className="chat-av" src={avatar} alt="" />
        <div className="chat-peer">
          <div className="chat-name">{peer.username || 'Chat'}</div>
          <div className="chat-status">{typing ? 'typing…' : online ? 'Active now' : 'Offline'}</div>
        </div>
        <div className="chat-menu-wrap">
          <button className="chat-menu-btn" onClick={() => setMenu((v) => !v)}>⋮</button>
          {menu ? (
            <>
              <div className="chat-menu-scrim" onClick={() => setMenu(false)} />
              <div className="chat-menu">
                <button onClick={toggleMute}>{muted ? '🔔 Unmute' : '🔕 Mute'}</button>
                <button onClick={clearChat}>🧹 Clear chat</button>
                <button onClick={deleteConversation}>🗑 Delete conversation</button>
                <button className="danger" onClick={block}>⛔ Block</button>
                <button className="danger" onClick={report}>🚩 Report</button>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <div className="chat-body">
        {loading ? (
          <div className="state"><div className="spinner" /></div>
        ) : messages.length === 0 ? (
          <div className="chat-empty">
            <img className="chat-empty-av" src={avatar} alt="" />
            <div className="chat-empty-name">{peer.username}</div>
            <div className="dim" style={{ fontSize: 13 }}>Say hello to start the conversation 👋</div>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={'bubble-row ' + (m.is_mine ? 'mine' : 'theirs')}>
              <div className={'bubble ' + (m.is_mine ? 'mine' : 'theirs') + (m.pending ? ' pending' : '')} title={timeShort(m.created_at)}>
                {m.content}
                {m.is_mine && !m.pending ? <button className="bubble-unsend" title="Unsend" onClick={() => unsend(m)}>✕</button> : null}
              </div>
            </div>
          ))
        )}
        {typing ? <div className="bubble-row theirs"><div className="bubble theirs typing"><span></span><span></span><span></span></div></div> : null}
        <div ref={endRef} />
      </div>

      <div className="chat-input">
        <input
          className="input"
          placeholder="Message…"
          value={text}
          onChange={(e) => onType(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
        />
        <button className="btn btn-primary chat-send" onClick={send} disabled={sending || !text.trim()}>➤</button>
      </div>
    </div>
  );
}
