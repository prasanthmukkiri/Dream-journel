import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../auth.jsx';
import { onSocket } from '../lib/socket';
import { KB, matchKB } from '../lib/supportKB';

// ── ECHO Customer Support ────────────────────────────────────────────────────
// Tier 1: a conversational assistant (typing indicator, personality, instant
// KB answers). Tier 2: seamless hand-off to the human team — live socket
// replies, date dividers, delivered ticks. Designed to feel like a real
// in-app messenger, not a form.

const SUPPORT_EMAIL = 'support@echodream.app';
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
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const endRef = useRef(null);
  const booted = useRef(false);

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

  // Boot: open existing human thread, or start the assistant conversation.
  useEffect(() => {
    if (booted.current) return; booted.current = true;
    api.supportMessages()
      .then((d) => {
        const msgs = d.messages || [];
        setThread(msgs);
        if (msgs.length) {
          // Returning user: keep their team thread, but the assistant still greets.
          setHumanMode(true);
          botSay(`Welcome back ${user?.username ? '@' + user.username : ''} 👋 I'm the ECHO Assistant — need an instant answer? Pick a topic below, or message the team directly and they'll reply here.`, {}, 800);
          setShowChips(true);
        } else {
          botSay(`Hi ${user?.username ? '@' + user.username : 'there'} 👋 I'm the ECHO Assistant. Ask me anything — coins, matching, privacy… I answer instantly. For anything deeper I'll bring in our human team.`, { chips: true }, 900);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live staff replies + gentle polling fallback.
  useEffect(() => {
    const off = onSocket('support:new', (m) => {
      if (m?.message) setThread((t) => (t.some((x) => x.id === m.message.id) ? t : [...t, m.message]));
    });
    const iv = setInterval(() => {
      if (humanMode) api.supportMessages().then((d) => setThread(d.messages || [])).catch(() => {});
    }, 25000);
    return () => { off(); clearInterval(iv); };
  }, [humanMode]);

  const pickTopic = (entry) => {
    meSay(entry.chip.replace(/^\S+\s/, ''));
    setShowChips(false);
    botSay(entry.answer, { offerHuman: true });
  };

  const connectHuman = async (prefill) => {
    setShowChips(false);
    if (humanMode && !prefill) {
      botSay('You’re already connected to the team — just type your message below 👇', {}, 400);
      return;
    }
    if (!humanMode) setItems((i) => [...i, { kind: 'sys', body: 'Connecting you to the ECHO support team…', at: Date.now() }]);
    setHumanMode(true);
    if (prefill) {
      try { const r = await api.sendSupport(prefill); setThread((t) => [...t, r.message]); } catch { /* manual retry */ }
    }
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
    const hit = matchKB(body);
    if (hit) botSay(hit.answer, { offerHuman: true });
    else botSay("Hmm, that one's beyond me — but our human team will know. Want me to connect you? Your question goes straight to them.", { offerConnect: body });
  };

  if (loading) return <div className="state"><div className="spinner" /><div>Opening support…</div></div>;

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
        <button className="ep-back" onClick={() => navigate(-1)}>‹</button>
        <div className="sup2-id">
          <Orb />
          <div>
            <div className="sup2-name">ECHO Support {humanMode ? <span className="sup2-badge">team</span> : <span className="sup2-badge bot">assistant</span>}</div>
            <div className="sup2-status"><span className={'sup2-dot' + (humanMode ? '' : ' cyan')} />{humanMode ? 'Team online · typically replies within a few hours' : 'Online · replies instantly'}</div>
          </div>
        </div>
        {humanMode ? (
          <button className="sup2-kb-btn" title="Instant answers" onClick={() => setShowChips((v) => !v)}>✨</button>
        ) : <span style={{ width: 38 }} />}
      </div>

      {/* Conversation */}
      <div className="sup2-body">
        {/* Assistant timeline */}
        {items.map((m, i) => (
          m.kind === 'sys' ? (
            <div key={i} className="sup2-divider"><span>{m.body}</span></div>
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
            {KB.map((k) => <button key={k.id} className="sup2-chip" onClick={() => pickTopic(k)}>{k.chip}</button>)}
            {!humanMode ? <button className="sup2-chip human" onClick={() => connectHuman()}>🎧 Talk to the team</button> : null}
          </div>
        ) : null}

        {typing ? (
          <div className="sup2-row them"><Orb small /><div className="sup2-bubble bot"><TypingDots /></div></div>
        ) : null}

        {/* Human thread */}
        {humanMode ? (
          <>
            {thread.length === 0 && !grouped.length ? (
              <div className="sup2-row them"><Orb small /><div className="sup2-bubble bot">You're connected 🎧 Describe your issue in as much detail as you can — the team sees it immediately and you'll get a notification when they reply.</div></div>
            ) : null}
            {grouped.map((m) => (
              m.divider ? (
                <div key={m.id} className="sup2-divider"><span>{m.divider}</span></div>
              ) : (
                <div key={m.id} className={'sup2-row ' + (m.sender === 'user' ? 'me' : 'them')}>
                  {m.sender !== 'user' ? <Orb small /> : null}
                  <div className="sup2-col">
                    <div className={'sup2-bubble ' + (m.sender === 'user' ? 'me' : 'staff')}>{m.body}</div>
                    <div className="sup2-meta">{m.sender === 'user' ? <>{timeShort(m.created_at)} ✓</> : <>ECHO team · {timeShort(m.created_at)}</>}</div>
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
