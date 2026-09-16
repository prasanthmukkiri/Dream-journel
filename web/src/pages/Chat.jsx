import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { api } from '../lib/api';
import { onSocket, emitSocket } from '../lib/socket';
import { fallbackAvatar } from '../utils/avatar';

// Kept in step with REPORT_CATEGORIES in backend/src/routes/messages.js and the
// picker in mobile ChatScreen. Child safety is listed on its own so those
// reports can be triaged first rather than buried inside "something else".
const REPORT_REASONS = [
  ['harassment',   'Harassment or bullying'],
  ['spam',         'Spam or a scam'],
  ['sexual',       'Sexual content'],
  ['child_safety', 'Child safety concern'],
  ['violence',     'Threat or violence'],
  ['other',        'Something else'],
];

const timeShort = (d) => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// "Today" / "Yesterday" / "Mon, Jul 14" (+ year when it isn't this year)
const dayLabel = (d) => {
  const dt = new Date(d), now = new Date();
  const yd = new Date(now); yd.setDate(now.getDate() - 1);
  if (dt.toDateString() === now.toDateString()) return 'Today';
  if (dt.toDateString() === yd.toDateString()) return 'Yesterday';
  const opts = { weekday: 'short', month: 'short', day: 'numeric' };
  if (dt.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return dt.toLocaleDateString(undefined, opts);
};

// Messenger-style timeline: date dividers between days, and consecutive
// messages from the same side within 5 minutes collapse into a group — tight
// spacing, one timestamp under the group's last bubble.
const GROUP_MS = 5 * 60 * 1000;
const buildTimeline = (messages) => {
  const rows = [];
  messages.forEach((m, i) => {
    const prev = messages[i - 1], next = messages[i + 1];
    if (!prev || dayLabel(prev.created_at) !== dayLabel(m.created_at)) {
      rows.push({ type: 'day', key: 'day-' + m.id, label: dayLabel(m.created_at) });
    }
    const sameAsPrev = prev && prev.is_mine === m.is_mine
      && dayLabel(prev.created_at) === dayLabel(m.created_at)
      && (new Date(m.created_at) - new Date(prev.created_at)) < GROUP_MS;
    const sameAsNext = next && next.is_mine === m.is_mine
      && dayLabel(next.created_at) === dayLabel(m.created_at)
      && (new Date(next.created_at) - new Date(m.created_at)) < GROUP_MS;
    rows.push({ type: 'msg', key: m.id, m, groupStart: !sameAsPrev, groupEnd: !sameAsNext });
  });
  return rows;
};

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
  const [reportOpen, setReportOpen] = useState(false);
  const [reportNote, setReportNote] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportErr, setReportErr] = useState(null);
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
  const report = () => {
    setMenu(false);
    setReportNote('');
    setReportErr(null);
    setReportOpen(true);
  };

  const submitReport = async (category) => {
    if (reportBusy) return;
    setReportBusy(true);
    setReportErr(null);
    try {
      await api.reportConversation(id, category, reportNote.trim());
      setReportOpen(false);
      showToast('Report sent — moderators will review it');
    } catch (e) {
      // Never say it was sent when it was not: someone reporting harassment
      // would walk away believing they are protected.
      setReportErr(e?.message || 'Report not sent. Please check your connection and try again.');
    } finally {
      setReportBusy(false);
    }
  };

  const avatar = peer.avatar || fallbackAvatar(peer.username || id);
  const timeline = useMemo(() => buildTimeline(messages), [messages]);

  return (
    <div className="chat">
      {toast ? <div className="pf-toast">{toast}</div> : null}

      {reportOpen ? (
        <div className="rp-scrim" onClick={() => !reportBusy && setReportOpen(false)}>
          <div className="rp-card" onClick={(e) => e.stopPropagation()}>
            <h3 className="rp-title">Report this conversation</h3>
            <p className="rp-sub">
              Moderators will be able to read the recent messages between you and @{peer.username || 'this person'}.
            </p>
            <textarea
              className="rp-note"
              value={reportNote}
              onChange={(e) => setReportNote(e.target.value)}
              placeholder="Anything else we should know? (optional)"
              maxLength={500}
              disabled={reportBusy}
            />
            <div className="rp-prompt">WHAT IS HAPPENING?</div>
            <div className="rp-reasons">
              {REPORT_REASONS.map(([key, label]) => (
                <button key={key} disabled={reportBusy} onClick={() => submitReport(key)}>🚩 {label}</button>
              ))}
            </div>
            {reportErr ? <div className="rp-err">{reportErr}</div> : null}
            <button className="rp-cancel" disabled={reportBusy} onClick={() => setReportOpen(false)}>Cancel</button>
          </div>
        </div>
      ) : null}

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
          timeline.map((row) => (
            row.type === 'day' ? (
              <div key={row.key} className="chat-day"><span>{row.label}</span></div>
            ) : (
              <div key={row.key} className={'bubble-row ' + (row.m.is_mine ? 'mine' : 'theirs') + (row.groupStart ? ' group-start' : '')}>
                <div className="bubble-col">
                  <div className={'bubble ' + (row.m.is_mine ? 'mine' : 'theirs') + (row.m.pending ? ' pending' : '') + (row.groupEnd ? '' : ' no-tail')}>
                    {row.m.content}
                    {row.m.is_mine && !row.m.pending ? <button className="bubble-unsend" title="Unsend" onClick={() => unsend(row.m)}>✕</button> : null}
                  </div>
                  {row.groupEnd ? (
                    <div className={'bubble-meta ' + (row.m.is_mine ? 'mine' : 'theirs')}>
                      {timeShort(row.m.created_at)}{row.m.is_mine ? (row.m.pending ? ' · sending…' : ' ✓') : ''}
                    </div>
                  ) : null}
                </div>
              </div>
            )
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
