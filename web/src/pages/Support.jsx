import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { smartBack } from '../utils/smartBack';
import { api } from '../lib/api';
import { useAuth } from '../auth.jsx';
import { onSocket } from '../lib/socket';
// Topics + answers come from the server knowledge base (single source of truth,
// shared with Android, editable without a release) — not a bundled copy.

// ── Hallune Customer Support ────────────────────────────────────────────────────
// Tier 1: a conversational assistant (typing indicator, personality, instant
// KB answers). Tier 2: seamless hand-off to the human team — live socket
// replies, date dividers, delivered ticks. Designed to feel like a real
// in-app messenger, not a form.

const SUPPORT_EMAIL = 'support@pravshi.com';
const timeShort = (d) => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayLabel = (d) => {
  const dt = new Date(d); const today = new Date();
  const yd = new Date(today); yd.setDate(today.getDate() - 1);
  if (dt.toDateString() === today.toDateString()) return 'Today';
  if (dt.toDateString() === yd.toDateString()) return 'Yesterday';
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const Orb = ({ small }) => <span className={'sup-orb' + (small ? ' sm' : '')}>🎧</span>;

function TypingDots() {
  return <span className="sup-typing"><i /><i /><i /></span>;
}

export default function Support() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [items, setItems] = useState([]);        // assistant timeline
  const [thread, setThread] = useState([]);      // human thread (server)
  const [humanMode, setHumanMode] = useState(false);
  const [typing, setTyping] = useState(false);
  const [showChips, setShowChips] = useState(false);
  const [topics, setTopics] = useState([]);      // suggested chips, served by the API
  // A past team conversation exists, but stays hidden behind a "View past
  // conversation" link so Support always opens clean on the assistant.
  const [hasHistory, setHasHistory] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [unreadHistory, setUnreadHistory] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState([]);   // closed conversations (history)
  const [pastView, setPastView] = useState(null); // { messages } — a read-only past chat
  const [accepted, setAccepted] = useState(false); // false = waiting for an agent ("connecting…")
  const [showPrev, setShowPrev] = useState(false); // collapse the previous-conversations list
  const endRef = useRef(null);
  const booted = useRef(false);

  const openPast = async (id) => {
    try { const d = await api.supportSession(id); setPastView({ id, messages: d.messages || [] }); }
    catch { /* ignore */ }
  };

  const scrollEnd = () => endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  useEffect(() => { scrollEnd(); }, [items, thread, typing, showChips]);

  // Assistant speaks with a human-ish typing pause.
  const botSay = useCallback((body, extra = {}, delay = 750) => {
    setTyping(true);
    setTimeout(() => {
      setTyping(false);
      setItems((i) => [...i, { kind: 'bot', body, at: Date.now(), ...extra }]);
    }, delay);
  }, []);
  const meSay = (body) => setItems((i) => [...i, { kind: 'me', body, at: Date.now() }]);

  // Clean slate: when a chat ends we reset to a single fresh greeting so the old
  // connecting/joined/ended system lines don't pile up in the assistant view.
  const resetAssistant = () => setItems([{ kind: 'bot', body: `Hi ${user?.username ? '@' + user.username : 'there'} 👋 I'm the Hallune Assistant. Ask me anything — coins, matching, privacy… I answer instantly. For anything deeper I'll bring in our human team.`, at: Date.now(), chips: true }]);

  // Boot: open existing human thread, or start the assistant conversation.
  useEffect(() => {
    if (booted.current) return; booted.current = true;
    api.supportTopics().then((d) => setTopics(d.topics || [])).catch(() => {});
    api.supportSessions().then((d) => setSessions(d.sessions || [])).catch(() => {});
    api.supportMessages()
      .then((d) => {
        const msgs = d.messages || [];
        setThread(msgs);
        setAccepted(!!d.accepted); // did an agent already join this open session?
        // Always open CLEAN on the assistant — never dump the old thread on top.
        // If a past conversation exists, it's tucked behind a "View past
        // conversation" link so returning users get a fresh start every time.
        setHasHistory(msgs.length > 0);
        setUnreadHistory(msgs.some((m) => m.sender === 'admin')); // team has replied
        botSay(`Hi ${user?.username ? '@' + user.username : 'there'} 👋 I'm the Hallune Assistant. Ask me anything — coins, matching, privacy… I answer instantly. For anything deeper I'll bring in our human team.`, { chips: true }, 800);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live staff replies + gentle polling fallback.
  useEffect(() => {
    const off = onSocket('support:new', (m) => {
      if (m?.message) {
        setThread((t) => (t.some((x) => x.id === m.message.id) ? t : [...t, m.message]));
        // A staff reply means an agent has joined → leave the "connecting…" state.
        if (m.message.sender === 'admin') {
          setAccepted(true);
          setItems((i) => i.map((x) => (x.connecting ? { ...x, connecting: false, body: '✓ Connected to the team.' } : x)));
        }
      }
    });
    const iv = setInterval(() => {
      if (humanMode) api.supportMessages().then((d) => setThread(d.messages || [])).catch(() => {});
    }, 25000);
    return () => { off(); clearInterval(iv); };
  }, [humanMode]);

  // A real agent pressed "Accept" → confirm live that a human has joined.
  useEffect(() => {
    const off = onSocket('support:accepted', (d) => {
      const agent = d?.agent || 'The team';
      setHumanMode(true);
      setAccepted(true); // out of the "connecting…" waiting state
      setShowHistory(true);
      setItems((i) => i.map((x) => (x.connecting ? { ...x, connecting: false, body: '✓ Connected to the team.' } : x))
        .concat([{ kind: 'sys', body: `✓ ${agent} from the Hallune team joined — they’ll reply here.`, at: Date.now() }]));
    });
    return off;
  }, []);

  // The team ended the chat → close it here too, tuck it into history, and drop
  // back to a clean assistant view. The next message opens a fresh conversation.
  useEffect(() => {
    const off = onSocket('support:ended', (d) => {
      setHumanMode(false); setAccepted(false); setThread([]); setShowHistory(false);
      resetAssistant(); // clean view; the ended chat is saved under Previous conversations
      api.supportSessions().then((s) => setSessions(s.sessions || [])).catch(() => {});
    });
    return off;
  }, []);

  // A chip is just a pre-written question — it goes through the same /ask path
  // as free text, so chips and typing can never give different answers.
  const pickTopic = (entry) => {
    meSay(entry.chip.replace(/^\S+\s/, ''));
    setShowChips(false);
    askAssistant(entry.question);
  };

  // Tier 1: ask the server assistant. `answered:false` → offer the human team.
  const askAssistant = async (question) => {
    setTyping(true);
    try {
      const r = await api.supportAsk(question);
      setTyping(false);
      if (r.answered && r.text) botSay(r.text, { offerHuman: true, action: r.action }, 0);
      else botSay("Hmm, that one's beyond me — but our human team will know. Want me to connect you? Your question goes straight to them.", { offerConnect: question }, 0);
    } catch {
      setTyping(false);
      botSay("I couldn't reach my knowledge base just then. Our human team can help — want me to connect you?", { offerConnect: question }, 0);
    }
  };

  const connectHuman = async (prefill) => {
    // Don't yank the user into a human thread while the assistant is still
    // answering — the reply lands a beat later and the hand-off looks broken.
    if (typing) return;
    setShowChips(false);
    if (humanMode && !prefill) {
      botSay('You’re already connected to the team — just type your message below 👇', {}, 400);
      return;
    }
    if (!humanMode) {
      // Real queue: a persistent "connecting…" spinner until an agent ACCEPTS
      // (support:accepted) or replies — not an instant fake "connected".
      setItems((i) => [...i, { kind: 'sys', body: 'Connecting you to the Hallune support team… An agent will join shortly.', connecting: true, at: Date.now() }]);
    }
    setHumanMode(true);
    setAccepted(false);          // waiting for an agent to accept
    setShowHistory(true);
    try {
      // With a message, send it (which also alerts staff); otherwise just signal
      // we're waiting so the team gets the popup + email before any message.
      if (prefill) { const r = await api.sendSupport(prefill); setThread((t) => [...t, r.message]); }
      else { await api.supportRequest(); }
    } catch { /* manual retry */ }
  };

  // Bring back the earlier team conversation on demand (kept out of the way by default).
  const revealHistory = () => {
    setShowHistory(true); setHumanMode(true); setUnreadHistory(false);
    api.supportMessages().then((d) => setThread(d.messages || [])).catch(() => {});
  };

  // User ends their own chat → closes it for both sides, back to a clean assistant.
  const endChat = async () => {
    if (!window.confirm('End this conversation? You can start a new one anytime.')) return;
    try { await api.supportEndChat(); } catch { /* ignore */ }
    setHumanMode(false); setAccepted(false); setThread([]); setShowHistory(false);
    resetAssistant(); // clean view; the ended chat is saved under Previous conversations
    api.supportSessions().then((s) => setSessions(s.sessions || [])).catch(() => {});
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setText('');

    if (humanMode) {
      setSending(true);
      try { const r = await api.sendSupport(body); setThread((t) => [...t, r.message]); }
      catch { setText(body); }
      finally { setSending(false); }
      return;
    }
    meSay(body);
    askAssistant(body);
  };

  if (loading) return <div className="state"><div className="spinner" /><div>Opening support…</div></div>;

  // Read-only view of a past (closed) conversation.
  if (pastView) {
    return (
      <div className="sup2">
        <div className="sup2-head">
          <button className="ep-back" onClick={() => setPastView(null)}>‹</button>
          <div className="sup2-id"><Orb /><div>
            <div className="sup2-name">Past conversation</div>
            <div className="sup2-status">Closed · read-only</div>
          </div></div>
          <span style={{ width: 38 }} />
        </div>
        <div className="sup2-body">
          {pastView.messages.length === 0 ? <div className="sup2-divider"><span>No messages</span></div> : null}
          {pastView.messages.map((m) => (
            <div key={m.id} className={'sup2-row ' + (m.sender === 'user' ? 'me' : 'them')}>
              {m.sender !== 'user' ? <Orb small /> : null}
              <div className="sup2-col">
                <div className={'sup2-bubble ' + (m.sender === 'user' ? 'me' : m.sender === 'bot' ? 'bot' : 'staff')}>{m.body}</div>
                <div className="sup2-meta">{m.sender === 'user' ? timeShort(m.created_at) : m.sender === 'bot' ? `Hallune Assistant · ${timeShort(m.created_at)}` : `Hallune team · ${timeShort(m.created_at)}`}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Human thread grouped by day for dividers
  const grouped = [];
  let lastDay = '';
  thread.forEach((m) => {
    const dl = dayLabel(m.created_at);
    if (dl !== lastDay) { grouped.push({ divider: dl, id: 'd' + m.id }); lastDay = dl; }
    grouped.push(m);
  });

  return (
    <div className="sup2">
      {/* Header */}
      <div className="sup2-head">
        <button className="ep-back" onClick={() => smartBack(navigate, '/help')}>‹</button>
        <div className="sup2-id">
          <Orb />
          <div>
            <div className="sup2-name">Hallune Support {humanMode ? <span className="sup2-badge">team</span> : <span className="sup2-badge bot">assistant</span>}</div>
            <div className="sup2-status"><span className={'sup2-dot' + (humanMode && accepted ? '' : ' cyan')} />{humanMode ? (accepted ? 'Team online · typically replies within a few hours' : 'Connecting you to an agent…') : 'Online · replies instantly'}</div>
          </div>
        </div>
        {humanMode ? (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button onClick={endChat} title="End chat" style={{ background: 'none', border: '1px solid rgba(248,113,113,0.4)', color: '#f87171', borderRadius: 999, padding: '5px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>End</button>
            <button className="sup2-kb-btn" title="Instant answers" onClick={() => setShowChips((v) => !v)}>✨</button>
          </div>
        ) : <span style={{ width: 38 }} />}
      </div>

      {/* Conversation. Always opens clean on the assistant; any past team
          conversation stays hidden behind a link so it never piles up on top. */}
      <div className="sup2-body">
        {/* Past conversation — tucked away until the user asks for it */}
        {hasHistory && !showHistory ? (
          <button className="sup2-history-link" onClick={revealHistory}>
            View past conversation{unreadHistory ? <span className="sup2-history-dot" /> : null}
          </button>
        ) : null}

        {/* Previous (closed) conversations — collapsed by default so they don't
            clutter the top; tap the header to expand, tap one to read it. */}
        {sessions.length > 0 ? (
          <div className="sup2-prev">
            <button className="sup2-prev-head" onClick={() => setShowPrev((v) => !v)}>
              <span>🕘 Previous conversations · {sessions.length}</span>
              <span className="sup2-prev-caret">{showPrev ? '▲' : '▼'}</span>
            </button>
            {showPrev ? sessions.map((s) => (
              <button key={s.id} className="sup2-prev-item" onClick={() => openPast(s.id)}>
                <span className="sup2-prev-date">{new Date(s.ended_at || s.started_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                <span className="sup2-prev-txt">{(s.first_message || 'Conversation').slice(0, 46)}</span>
                <span className="sup2-prev-arrow">›</span>
              </button>
            )) : null}
          </div>
        ) : null}

        {/* Assistant timeline */}
        {items.map((m, i) => (
          m.kind === 'sys' ? (
            <div key={i} className="sup2-divider"><span>{m.connecting ? <span className="spinner" style={{ width: 12, height: 12, display: 'inline-block', marginRight: 7, verticalAlign: -1 }} /> : null}{m.body}</span></div>
          ) : (
            <div key={i} className={'sup2-row ' + (m.kind === 'me' ? 'me' : 'them')}>
              {m.kind !== 'me' ? <Orb small /> : null}
              <div className="sup2-col">
                <div className={'sup2-bubble ' + (m.kind === 'me' ? 'me' : 'bot')}>{m.body}</div>
                {m.offerHuman ? (
                  <div className="sup2-actions">
                    <button className="sup2-mini" onClick={() => { setItems((x) => x.map((y, yi) => (yi === i ? { ...y, offerHuman: false } : y))); botSay('Anything else? Just ask — or tap ✨ for topics.', { chips: true }, 500); }}>👍 That helped</button>
                    <button className="sup2-mini human" onClick={() => connectHuman()}>🎧 Talk to the team</button>
                  </div>
                ) : null}
                {m.offerConnect ? (
                  <div className="sup2-actions">
                    <button className="sup2-mini human" onClick={() => connectHuman(m.offerConnect)}>🎧 Yes — send it to the team</button>
                  </div>
                ) : null}
                {m.chips || (showChips && i === items.length - 1 && !humanMode) ? null : null}
              </div>
            </div>
          )
        ))}

        {/* Topic chips (assistant mode after greeting, or toggled in human mode) */}
        {((items.some((m) => m.chips) && !humanMode) || showChips) && !typing ? (
          <div className="sup2-chips">
            {topics.map((k) => <button key={k.id} className="sup2-chip" onClick={() => pickTopic(k)}>{k.chip}</button>)}
            {!humanMode ? <button className="sup2-chip human" onClick={() => connectHuman()}>🎧 Talk to the team</button> : null}
          </div>
        ) : null}

        {typing ? (
          <div className="sup2-row them"><Orb small /><div className="sup2-bubble bot"><TypingDots /></div></div>
        ) : null}

        {/* Human thread — only once revealed (via the link) or after connecting.
            Renders below the assistant, so live team replies land at the bottom. */}
        {showHistory ? (
          <>
            <div className="sup2-divider"><span>Your conversation with the team</span></div>
            {thread.length === 0 && !grouped.length ? (
              accepted ? (
                <div className="sup2-row them"><Orb small /><div className="sup2-bubble bot">You're connected 🎧 Describe your issue in as much detail as you can — the team will reply right here.</div></div>
              ) : (
                <div className="sup2-row them"><Orb small /><div className="sup2-bubble bot"><span className="spinner" style={{ width: 12, height: 12, display: 'inline-block', marginRight: 8, verticalAlign: -1 }} />Connecting you to the team — an agent will join shortly. You can describe your issue now; they'll see it the moment they join.</div></div>
              )
            ) : null}
            {grouped.map((m) => (
              m.divider ? (
                <div key={m.id} className="sup2-divider"><span>{m.divider}</span></div>
              ) : (
                <div key={m.id} className={'sup2-row ' + (m.sender === 'user' ? 'me' : 'them')}>
                  {m.sender !== 'user' ? <Orb small /> : null}
                  <div className="sup2-col">
                    <div className={'sup2-bubble ' + (m.sender === 'user' ? 'me' : 'staff')}>{m.body}</div>
                    {/* The assistant is labelled distinctly from staff — a user
                        should always be able to tell a bot answered, not a person. */}
                    <div className="sup2-meta">
                      {m.sender === 'user'
                        ? <>{timeShort(m.created_at)} ✓</>
                        : m.sender === 'bot'
                          ? <>Hallune Assistant · {timeShort(m.created_at)}</>
                          : <>Hallune team · {timeShort(m.created_at)}</>}
                    </div>
                  </div>
                </div>
              )
            ))}
          </>
        ) : null}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <div className="sup2-input">
        <input
          className="input"
          placeholder={humanMode ? 'Message the support team…' : 'Ask me anything…'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') send(); }}
        />
        <button className="sup2-send" onClick={send} disabled={sending || !text.trim()}>{sending ? <span className="spinner" style={{ width: 15, height: 15 }} /> : '➤'}</button>
      </div>
      <div className="sup-foot">Prefer email? <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></div>
    </div>
  );
}
