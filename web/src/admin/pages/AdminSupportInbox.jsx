import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { adminApi, ADMIN_BASE_URL, getAdminToken } from '../adminApi';
import AdminShell from '../AdminShell.jsx';
import { timeAgo } from '../../components/JournalCard.jsx';
import { io } from 'socket.io-client';

// ── Support Inbox: live customer-support console for superadmin + support
//    staff. Threads on the left (unread-first), conversation on the right.
//    New user messages arrive in real time over the staff socket room.

const timeShort = (d) => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// Why the assistant escalated. Mirrors triageFor() in supportBotService.
const TRIAGE_LABEL = {
  high_stakes: 'Billing / safety',
  human_requested: 'Asked for a human',
  llm_error: 'Assistant error',
  llm_unavailable: 'Assistant offline',
  error: 'Assistant error',
  no_match: 'No article matched',
  low_confidence: 'Weak match',
  model_abstained: 'Not covered by articles',
};

export default function AdminSupportInbox() {
  const [threads, setThreads] = useState([]);
  const [sel, setSel] = useState(null);           // selected thread (user)
  const [sessionStatus, setSessionStatus] = useState('none'); // open | closed | none
  const [accepted, setAccepted] = useState(false);            // has an agent accepted this open chat?
  const [userSessions, setUserSessions] = useState([]);       // selected user's past (closed) chats
  const [showUserPrev, setShowUserPrev] = useState(false);
  const [pastView, setPastView] = useState(null);             // { messages } read-only past chat
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [msgLoading, setMsgLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);
  const selRef = useRef(null);
  selRef.current = sel;

  const loadThreads = useCallback(() => {
    adminApi.supportThreads()
      // Urgency first (billing/safety before "how do I post"), then unread, then recency.
      .then((d) => setThreads((d.threads || []).sort((a, b) =>
        (b.bot_priority ?? -1) - (a.bot_priority ?? -1)
        || Number(b.unread) - Number(a.unread)
        || new Date(b.last_at) - new Date(a.last_at))))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadThreads(); }, [loadThreads]);

  // Staff socket: user messages land instantly (admins join the 'staff' room).
  useEffect(() => {
    const s = io(ADMIN_BASE_URL, { auth: { token: getAdminToken() }, transports: ['websocket', 'polling'] });
    s.on('support:new', (m) => {
      loadThreads();
      if (m?.userId && selRef.current?.user_id === m.userId && m.message) {
        setMessages((x) => (x.some((y) => y.id === m.message.id) ? x : [...x, m.message]));
      }
    });
    // The user (or another agent) ended the chat → reflect it live in the open thread.
    s.on('support:closed', (d) => {
      loadThreads();
      if (d?.userId && selRef.current?.user_id === d.userId) setSessionStatus('closed');
    });
    const iv = setInterval(loadThreads, 30000); // polling fallback
    return () => { s.disconnect(); clearInterval(iv); };
  }, [loadThreads]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [messages]);

  const openThread = async (t) => {
    setSel(t); setMsgLoading(true); setSessionStatus('none'); setAccepted(false);
    setPastView(null); setShowUserPrev(false);
    adminApi.supportUserSessions(t.user_id).then((d) => setUserSessions(d.sessions || [])).catch(() => setUserSessions([]));
    try {
      const d = await adminApi.supportThread(t.user_id);
      setMessages(d.messages || []);
      setSessionStatus(d.sessionStatus || 'none');
      setAccepted(!!d.accepted);
      setThreads((ts) => ts.map((x) => (x.user_id === t.user_id ? { ...x, unread: 0 } : x)));
    } catch { /* ignore */ }
    finally { setMsgLoading(false); }
  };

  const openUserPast = async (id) => {
    try { const d = await adminApi.supportSessionMessages(id); setPastView({ messages: d.messages || [] }); }
    catch { /* ignore */ }
  };

  // Accept a waiting user → they flip from "connecting…" to connected. Then reply.
  const acceptChat = async () => {
    if (!sel) return;
    try { await adminApi.acceptSupport(sel.user_id); setAccepted(true); loadThreads(); }
    catch { /* ignore */ }
  };

  // End the live chat → the user is told it's closed and gets a fresh one; the
  // old conversation moves to their history. A later reply reopens a new session.
  const endChat = async () => {
    if (!sel || sessionStatus !== 'open') return;
    if (!window.confirm(`End the chat with @${sel.username}? They'll be told it was closed and can start a fresh conversation.`)) return;
    try { await adminApi.endSupport(sel.user_id); setSessionStatus('closed'); loadThreads(); }
    catch { /* ignore */ }
  };

  // Arriving from the "Accept & reply" popup → jump straight into that user's
  // thread once the list has loaded.
  const location = useLocation();
  const autoOpened = useRef(false);
  useEffect(() => {
    const openUser = location.state?.openUser;
    if (!openUser || autoOpened.current || !threads.length) return;
    const t = threads.find((x) => x.user_id === openUser);
    if (t) { autoOpened.current = true; openThread(t); }
  }, [threads, location.state]); // eslint-disable-line react-hooks/exhaustive-deps

  const reply = async () => {
    const body = text.trim();
    if (!body || !sel || sending) return;
    setSending(true); setText('');
    try {
      const r = await adminApi.replySupport(sel.user_id, body);
      setMessages((m) => [...m, r.message]);
      setSessionStatus('open'); setAccepted(true); // replying (re)opens + accepts
      loadThreads();
    } catch { setText(body); }
    finally { setSending(false); }
  };

  const totalUnread = threads.reduce((s, t) => s + Number(t.unread || 0), 0);

  return (
    <AdminShell title="Support Inbox" subtitle={totalUnread ? `${totalUnread} unread message${totalUnread === 1 ? '' : 's'}` : 'All caught up'}>
      <div className="adm-inbox">
        {/* Threads */}
        <div className="adm-inbox-list">
          {loading ? <div className="adm-loading"><span className="adm-spin" /></div>
          : threads.length === 0 ? <div className="adm-empty" style={{ padding: 30 }}>No support conversations yet.</div>
          : threads.map((t) => (
            <button key={t.user_id} className={'adm-thread' + (sel?.user_id === t.user_id ? ' active' : '')} onClick={() => openThread(t)}>
              {t.avatar_url ? <img className="adm-mini-av img" src={t.avatar_url} alt="" /> : <div className="adm-mini-av">{(t.username || '?')[0].toUpperCase()}</div>}
              <div className="adm-mini-body">
                <div className="adm-thread-top">
                  <span className="adm-mini-name">@{t.username}</span>
                  <span className="adm-thread-time">{timeAgo(t.last_at)}</span>
                </div>
                <div className={'adm-mini-sub' + (Number(t.unread) ? ' unread' : '')}>
                  {t.last_body ? <>{t.last_sender === 'admin' ? 'You: ' : ''}{t.last_body}</> : <em style={{ color: '#c4b5fd' }}>Waiting to connect…</em>}
                </div>
                {/* A user who tapped "Talk to the team" and is waiting for an agent. */}
                {t.waiting ? (
                  <div className="adm-triage p2">⏳ Waiting for an agent</div>
                ) : t.bot_reason ? (
                  <div className={'adm-triage p' + (t.bot_priority ?? 0)}>
                    {TRIAGE_LABEL[t.bot_reason] || 'Needs a human'}
                  </div>
                ) : null}
              </div>
              {Number(t.unread) ? <span className="adm-navbadge">{t.unread}</span> : null}
            </button>
          ))}
        </div>

        {/* Conversation */}
        <div className="adm-inbox-chat">
          {!sel ? (
            <div className="adm-empty" style={{ margin: 'auto' }}>Select a conversation to reply.<br /><span style={{ fontSize: 12 }}>Users see replies instantly in their app + website, with a push notification.</span></div>
          ) : (
            <>
              <div className="adm-inbox-head">
                {sel.avatar_url ? <img className="adm-mini-av img" src={sel.avatar_url} alt="" /> : <div className="adm-mini-av">{(sel.username || '?')[0].toUpperCase()}</div>}
                <div className="adm-mini-name">@{sel.username}</div>
                {sessionStatus === 'open' && !accepted ? (
                  <button className="adm-btn adm-btn-primary" style={{ marginLeft: 'auto' }} onClick={acceptChat}>✓ Accept</button>
                ) : sessionStatus === 'open' && accepted ? (
                  <button className="adm-btn" style={{ marginLeft: 'auto', color: '#f87171', borderColor: 'rgba(248,113,113,0.4)' }} onClick={endChat}>End chat</button>
                ) : sessionStatus === 'closed' ? (
                  <span style={{ marginLeft: 'auto', fontSize: 12, color: '#9a93bd', fontWeight: 700 }}>● Ended</span>
                ) : null}
              </div>
              <div className="adm-inbox-msgs">
                {pastView ? (
                  <>
                    <button className="adm-btn" style={{ alignSelf: 'flex-start', marginBottom: 10 }} onClick={() => setPastView(null)}>‹ Back to current chat</button>
                    {pastView.messages.length === 0 ? <div style={{ textAlign: 'center', color: '#9a93bd', fontSize: 12, padding: 10 }}>No messages</div> : null}
                    {pastView.messages.map((m) => (
                      <div key={m.id} className={'adm-smsg ' + (m.sender === 'admin' ? 'mine' : 'theirs')}>
                        <div className="adm-sbubble">{m.body}</div>
                        <div className="adm-stime">{m.sender === 'admin' ? 'Support' : `@${sel.username}`} · {timeShort(m.created_at)}</div>
                      </div>
                    ))}
                  </>
                ) : (
                  <>
                    {/* Per-user history — this user's past (closed) conversations. */}
                    {userSessions.length > 0 ? (
                      <div style={{ marginBottom: 10 }}>
                        <button onClick={() => setShowUserPrev((v) => !v)} style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: '8px 12px', color: '#9a93bd', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                          <span>🕘 Previous conversations · {userSessions.length}</span><span>{showUserPrev ? '▲' : '▼'}</span>
                        </button>
                        {showUserPrev ? userSessions.map((s) => (
                          <button key={s.id} onClick={() => openUserPast(s.id)} style={{ width: '100%', display: 'flex', gap: 10, alignItems: 'center', background: 'none', border: 'none', borderBottom: '1px solid rgba(255,255,255,0.05)', padding: '9px 6px', color: '#cdc6e8', fontSize: 12.5, cursor: 'pointer', textAlign: 'left' }}>
                            <span style={{ color: '#9a93bd', fontWeight: 700, whiteSpace: 'nowrap' }}>{new Date(s.ended_at || s.started_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{(s.first_message || 'Conversation').slice(0, 50)}</span>
                            <span style={{ color: '#6c648c' }}>›</span>
                          </button>
                        )) : null}
                      </div>
                    ) : null}
                    {msgLoading ? <div className="adm-loading"><span className="adm-spin" /></div>
                    : messages.map((m) => (
                      <div key={m.id} className={'adm-smsg ' + (m.sender === 'admin' ? 'mine' : 'theirs')}>
                        <div className="adm-sbubble">{m.body}</div>
                        <div className="adm-stime">{m.sender === 'admin' ? 'Support' : `@${sel.username}`} · {timeShort(m.created_at)}</div>
                      </div>
                    ))}
                    {sessionStatus === 'open' && !accepted && messages.length === 0 ? (
                      <div style={{ textAlign: 'center', fontSize: 13, color: '#c4b5fd', padding: '14px 0' }}>⏳ This user is waiting to talk — click <b>Accept</b> to connect them.</div>
                    ) : null}
                    {sessionStatus === 'closed' ? (
                      <div style={{ textAlign: 'center', fontSize: 12, color: '#9a93bd', padding: '10px 0' }}>Conversation ended · a reply starts a new one</div>
                    ) : null}
                    <div ref={endRef} />
                  </>
                )}
              </div>
              <div className="adm-inbox-input">
                <input className="adm-input" placeholder={sessionStatus === 'closed' ? `Reply to start a new chat with @${sel.username}…` : `Reply to @${sel.username}…`} value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') reply(); }} />
                <button className="adm-btn adm-btn-primary" onClick={reply} disabled={sending || !text.trim()}>{sending ? <span className="adm-spin" /> : 'Send'}</button>
              </div>
            </>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
