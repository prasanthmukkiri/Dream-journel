// ── Support chat — conversational assistant → live human team ───────────────
// Tier 1: the Hallune Assistant answers instantly from the shared knowledge base
// (typing dots, topic chips, personality). Tier 2: seamless hand-off to the
// human support thread (socket-live replies). Mirrors the website's /support.
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity, ActivityIndicator,
  FlatList, Platform, KeyboardAvoidingView, Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { getSupportMessages, sendSupportMessage, getSupportTopics, askSupport, requestSupport, endSupportChat, getSupportSessions, getSupportSession } from '../services/api';
import { onSocket } from '../services/socket';
import { colors } from '../utils/theme';
import haptics from '../utils/haptics';
// Topics + answers come from the server knowledge base (single source of truth,
// shared with the website, editable without an app release) — not a bundled copy.

const Orb = ({ size = 26 }) => (
  <LinearGradient colors={['#7c3aed', '#d946ef', '#ec4899']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
    style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}>
    <Text style={{ fontSize: size * 0.46 }}>🎧</Text>
  </LinearGradient>
);

function TypingDots() {
  const [tick, setTick] = useState(0);
  useEffect(() => { const iv = setInterval(() => setTick((t) => (t + 1) % 3), 320); return () => clearInterval(iv); }, []);
  return (
    <View style={{ flexDirection: 'row', gap: 4, paddingVertical: 4, paddingHorizontal: 2 }}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#9d93bd', opacity: tick === i ? 1 : 0.3 }} />
      ))}
    </View>
  );
}

export default function SupportChatTab() {
  const [thread, setThread] = useState([]);   // server messages
  const [items, setItems] = useState([]);     // assistant timeline
  const [humanMode, setHumanMode] = useState(false);
  const [typing, setTyping] = useState(false);
  const [showChips, setShowChips] = useState(false);
  const [topics, setTopics] = useState([]);   // suggested chips, served by the API
  // A past team conversation exists, but stays hidden behind a "View past
  // conversation" link so Support always opens clean on the assistant.
  const [hasHistory, setHasHistory] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [unreadHistory, setUnreadHistory] = useState(false);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [sessions, setSessions] = useState([]);   // closed conversations (history)
  const [pastView, setPastView] = useState(null); // { messages } — a read-only past chat
  const [accepted, setAccepted] = useState(false); // false = waiting for an agent ("connecting…")
  const [showPrev, setShowPrev] = useState(false); // collapse the previous-conversations list
  const listRef = useRef(null);
  const booted = useRef(false);

  const openPast = async (id) => {
    try { const { data } = await getSupportSession(id); setPastView({ messages: data.messages || [] }); }
    catch (_) { /* ignore */ }
  };

  const scrollEnd = () => setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 120);

  const botSay = useCallback((body, extra = {}, delay = 750) => {
    setTyping(true);
    setTimeout(() => {
      setTyping(false);
      setItems((i) => [...i, { kind: 'bot', body, id: 'b' + Date.now() + Math.random(), ...extra }]);
      scrollEnd();
    }, delay);
  }, []);
  const meSay = (body) => { setItems((i) => [...i, { kind: 'me', body, id: 'm' + Date.now() }]); scrollEnd(); };

  // Clean slate when a chat ends — reset to one fresh greeting so old
  // connecting/joined/ended lines don't pile up in the assistant view.
  const resetAssistant = () => setItems([{ kind: 'bot', body: "Hi 👋 I'm the Hallune Assistant. Pick a topic or type your question — I answer instantly. Anything deeper, I'll bring in our human team.", id: 'greet' + Date.now(), chips: true }]);

  const load = useCallback(async () => {
    try { const { data } = await getSupportMessages(); setThread(data.messages || []); setAccepted(!!data.accepted); return data.messages || []; }
    catch (_) { return []; } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    getSupportTopics().then(({ data }) => setTopics(data.topics || [])).catch(() => {});
    getSupportSessions().then(({ data }) => setSessions(data.sessions || [])).catch(() => {});
    load().then((msgs) => {
      // Always open CLEAN on the assistant — never dump the old thread on top.
      // A past team conversation is tucked behind a "View past conversation"
      // link so returning users get a fresh start every time.
      setHasHistory(msgs.length > 0);
      setUnreadHistory(msgs.some((m) => m.sender === 'admin')); // team has replied
      botSay("Hi 👋 I'm the Hallune Assistant. Pick a topic or type your question — I answer instantly. Anything deeper, I'll bring in our human team.", { chips: true }, 900);
    });
    const off = onSocket('support:new', () => { load(); scrollEnd(); });
    // A real agent pressed "Accept" → confirm live that a human has joined.
    const offAccepted = onSocket('support:accepted', (d) => {
      const agent = d?.agent || 'The team';
      setHumanMode(true);
      setAccepted(true); // out of the "connecting…" waiting state
      setItems((i) => [...i, { kind: 'sys', body: `✓ ${agent} from the Hallune team joined — they'll reply here.`, id: 'acc' + Date.now() }]);
      scrollEnd();
    });
    // The team ended the chat → close it here, tuck it into history, back to a
    // clean assistant view. The next message opens a fresh conversation.
    const offEnded = onSocket('support:ended', () => {
      setHumanMode(false); setAccepted(false); setThread([]); setShowHistory(false);
      resetAssistant(); // clean view; the ended chat is saved under Previous conversations
      getSupportSessions().then(({ data }) => setSessions(data.sessions || [])).catch(() => {});
      scrollEnd();
    });
    return () => { off && off(); offAccepted && offAccepted(); offEnded && offEnded(); };
  }, [load, botSay]);

  // A chip is just a pre-written question — it goes through the same /ask path
  // as free text, so chips and typing can never give different answers.
  const pickTopic = (entry) => {
    haptics.select();
    setShowChips(false);
    meSay(entry.chip.replace(/^\S+\s/, ''));
    askAssistant(entry.question);
  };

  // Tier 1: ask the server assistant. `answered:false` → offer the human team.
  const askAssistant = useCallback(async (question) => {
    setTyping(true);
    try {
      const { data } = await askSupport(question);
      setTyping(false);
      if (data.answered && data.text) {
        setItems((i) => [...i, { kind: 'bot', body: data.text, id: 'b' + Date.now(), offerHuman: true, action: data.action }]);
      } else {
        setItems((i) => [...i, { kind: 'bot', body: "That one's beyond me — but our human team will know. Want me to connect you? Your question goes straight to them.", id: 'b' + Date.now(), offerConnect: question }]);
      }
      scrollEnd();
    } catch (_) {
      setTyping(false);
      setItems((i) => [...i, { kind: 'bot', body: "I couldn't reach my knowledge base just then. Our human team can help — want me to connect you?", id: 'b' + Date.now(), offerConnect: question }]);
      scrollEnd();
    }
  }, []);

  const connectHuman = async (prefill) => {
    // Don't yank the user into a human thread while the assistant is still
    // answering — the reply lands a beat later and the hand-off looks broken.
    if (typing) return;
    haptics.medium();
    setShowChips(false);
    if (humanMode && !prefill) {
      botSay('You’re already connected to the team — just type your message below 👇', {}, 400);
      return;
    }
    if (!humanMode) setItems((i) => [...i, { kind: 'sys', body: 'Connecting you to the Hallune support team… An agent will join shortly.', id: 's' + Date.now() }]);
    setHumanMode(true);
    setAccepted(false);          // waiting for an agent to accept
    setShowHistory(true);
    try {
      // With a message, send it (also alerts staff); otherwise just signal we're
      // waiting so the team gets the popup + email before any message.
      if (prefill) { const { data } = await sendSupportMessage(prefill); setThread((t) => [...t, data.message]); }
      else { await requestSupport(); }
    } catch (_) {}
    scrollEnd();
  };

  // Bring back the earlier team conversation on demand (hidden by default).
  const revealHistory = () => { haptics.select(); setShowHistory(true); setHumanMode(true); setUnreadHistory(false); load(); scrollEnd(); };

  // User ends their own chat → closes it for both sides, back to a clean assistant.
  const endChat = () => {
    Alert.alert('End chat', 'End this conversation? You can start a new one anytime.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'End chat', style: 'destructive', onPress: async () => {
        try { await endSupportChat(); } catch (_) {}
        setHumanMode(false); setAccepted(false); setThread([]); setShowHistory(false);
        resetAssistant(); // clean view; the ended chat is saved under Previous conversations
        getSupportSessions().then(({ data }) => setSessions(data.sessions || [])).catch(() => {});
      } },
    ]);
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setText('');
    if (humanMode) {
      setSending(true);
      try { const { data } = await sendSupportMessage(body); setThread((m) => [...m, data.message]); scrollEnd(); }
      catch (_) { setText(body); } finally { setSending(false); }
      return;
    }
    meSay(body);
    askAssistant(body);
  };

  if (loading) return <View style={c.center}><ActivityIndicator color="#a855f7" /></View>;

  // Read-only view of a past (closed) conversation.
  if (pastView) {
    return (
      <View style={{ flex: 1 }}>
        <View style={c.status}>
          <TouchableOpacity onPress={() => setPastView(null)} style={{ paddingRight: 8 }}>
            <Ionicons name="chevron-back" size={20} color={colors.text} />
          </TouchableOpacity>
          <Text style={c.statusTxt}>Past conversation · read-only</Text>
        </View>
        <FlatList
          data={pastView.messages}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={{ padding: 16 }}
          ListEmptyComponent={<Text style={[c.sysTxt, { textAlign: 'center', marginTop: 20 }]}>No messages</Text>}
          renderItem={({ item }) => {
            const mine = item.sender === 'user';
            return (
              <View style={[c.row, mine ? c.rowMe : c.rowThem]}>
                {!mine ? <Orb /> : null}
                <View style={{ maxWidth: '80%' }}>
                  <View style={[c.bubble, mine ? c.bubMe : item.sender === 'admin' ? c.bubStaff : c.bubBot]}>
                    {item.sender === 'admin' ? <Text style={c.staffName}>Hallune Support</Text> : null}
                    <Text style={c.bubTxt}>{item.body}</Text>
                  </View>
                </View>
              </View>
            );
          }}
        />
      </View>
    );
  }

  const assistantRows = items.map((m) => ({ ...m, src: 'assistant' }));
  // sender='bot' = the server-side assistant. Render it as the assistant, NOT
  // as 'staff' — a 'staff' bubble is stamped "Hallune Support" and would pass a
  // bot answer off as a human reply. (Legacy rows only; the assistant no longer
  // writes into the team thread.)
  const threadRows = showHistory ? thread.map((m) => ({
    ...m, src: 'thread',
    kind: m.sender === 'user' ? 'me' : m.sender === 'bot' ? 'bot' : 'staff',
  })) : [];
  // Always assistant-first (clean start). The team thread only appears once the
  // user reveals it or connects — then it renders below, a divider marking it.
  const divider = showHistory && threadRows.length ? [{ kind: 'divider', body: 'Your conversation with the team', id: 'div-team' }] : [];
  const rows = [...assistantRows, ...divider, ...threadRows];

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <View style={c.status}>
        <View style={[c.dot, { backgroundColor: humanMode && accepted ? '#22c55e' : '#22d3ee' }]} />
        <Text style={c.statusTxt}>{humanMode ? (accepted ? 'Hallune team · typically replies within a few hours' : 'Connecting you to an agent…') : 'Hallune Assistant · replies instantly'}</Text>
        {humanMode ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <TouchableOpacity onPress={() => { haptics.select(); endChat(); }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={{ fontSize: 12, fontWeight: '800', color: '#f87171' }}>End</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { haptics.select(); setShowChips((v) => !v); scrollEnd(); }}>
              <Text style={{ fontSize: 15 }}>✨</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      <FlatList
        ref={listRef}
        data={rows}
        keyExtractor={(m) => String(m.id)}
        contentContainerStyle={{ padding: 16, flexGrow: 1 }}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        ListHeaderComponent={
          <>
            {hasHistory && !showHistory ? (
              <TouchableOpacity style={c.historyLink} onPress={revealHistory} activeOpacity={0.8}>
                <Ionicons name="time-outline" size={14} color={colors.subtitle} />
                <Text style={c.historyTxt}>View past conversation</Text>
                {unreadHistory ? <View style={c.historyDot} /> : null}
              </TouchableOpacity>
            ) : null}
            {sessions.length > 0 ? (
              <View style={c.prevWrap}>
                <TouchableOpacity style={c.prevHead} onPress={() => { haptics.select(); setShowPrev((v) => !v); }} activeOpacity={0.8}>
                  <Text style={c.prevHeadTxt}>🕘 Previous conversations · {sessions.length}</Text>
                  <Ionicons name={showPrev ? 'chevron-up' : 'chevron-down'} size={15} color={colors.muted} />
                </TouchableOpacity>
                {showPrev ? sessions.map((s) => (
                  <TouchableOpacity key={s.id} style={c.prevItem} onPress={() => openPast(s.id)} activeOpacity={0.8}>
                    <Text style={c.prevDate}>{new Date(s.ended_at || s.started_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</Text>
                    <Text style={c.prevTxt} numberOfLines={1}>{s.first_message || 'Conversation'}</Text>
                    <Ionicons name="chevron-forward" size={15} color={colors.muted} />
                  </TouchableOpacity>
                )) : null}
              </View>
            ) : null}
          </>
        }
        renderItem={({ item }) => {
          if (item.kind === 'sys') return (
            <View style={c.sysRow}><View style={c.sysLine} /><Text style={c.sysTxt}>{item.body}</Text><View style={c.sysLine} /></View>
          );
          if (item.kind === 'divider') return (
            <View style={c.sysRow}><View style={c.sysLine} /><Text style={c.sysTxt}>{item.body}</Text><View style={c.sysLine} /></View>
          );
          const mine = item.kind === 'me';
          return (
            <View style={[c.row, mine ? c.rowMe : c.rowThem]}>
              {!mine ? <Orb /> : null}
              <View style={{ maxWidth: '80%' }}>
                <View style={[c.bubble, mine ? c.bubMe : item.kind === 'staff' ? c.bubStaff : c.bubBot]}>
                  {item.kind === 'staff' ? <Text style={c.staffName}>Hallune Support</Text> : null}
                  <Text style={c.bubTxt}>{item.body}</Text>
                </View>
                {item.offerHuman ? (
                  <View style={c.actions}>
                    <TouchableOpacity style={c.mini} activeOpacity={0.8}
                      onPress={() => { haptics.select(); setItems((x) => x.map((y) => (y.id === item.id ? { ...y, offerHuman: false } : y))); botSay('Anything else? Just ask ✨', { chips: true }, 500); }}>
                      <Text style={c.miniTxt}>👍 That helped</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[c.mini, c.miniHuman]} activeOpacity={0.8} onPress={() => connectHuman()}>
                      <Text style={[c.miniTxt, c.miniHumanTxt]}>🎧 Talk to the team</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
                {item.offerConnect ? (
                  <View style={c.actions}>
                    <TouchableOpacity style={[c.mini, c.miniHuman]} activeOpacity={0.8} onPress={() => connectHuman(item.offerConnect)}>
                      <Text style={[c.miniTxt, c.miniHumanTxt]}>🎧 Yes — send it to the team</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            </View>
          );
        }}
        ListFooterComponent={
          <>
            {((items.some((m) => m.chips) && !humanMode) || showChips) && !typing ? (
              <View style={c.chips}>
                {topics.map((k) => (
                  <TouchableOpacity key={k.id} style={c.chip} onPress={() => pickTopic(k)} activeOpacity={0.8}>
                    <Text style={c.chipTxt}>{k.chip}</Text>
                  </TouchableOpacity>
                ))}
                {!humanMode ? (
                  <TouchableOpacity style={[c.chip, c.chipHuman]} onPress={() => connectHuman()} activeOpacity={0.8}>
                    <Text style={[c.chipTxt, c.miniHumanTxt]}>🎧 Talk to the team</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
            {typing ? (
              <View style={[c.row, c.rowThem]}><Orb /><View style={[c.bubble, c.bubBot]}><TypingDots /></View></View>
            ) : null}
            {humanMode && thread.length === 0 ? (
              accepted ? (
                <View style={[c.row, c.rowThem]}>
                  <Orb />
                  <View style={{ maxWidth: '80%' }}>
                    <View style={[c.bubble, c.bubBot]}><Text style={c.bubTxt}>You're connected 🎧 Describe your issue — the team will reply right here.</Text></View>
                  </View>
                </View>
              ) : (
                <View style={[c.row, c.rowThem]}>
                  <Orb />
                  <View style={{ maxWidth: '80%' }}>
                    <View style={[c.bubble, c.bubBot, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
                      <ActivityIndicator size="small" color="#a855f7" />
                      <Text style={[c.bubTxt, { flexShrink: 1 }]}>Connecting you to the team — an agent will join shortly. You can describe your issue now.</Text>
                    </View>
                  </View>
                </View>
              )
            ) : null}
          </>
        }
      />

      <View style={c.inputBar}>
        <TextInput style={c.chatInput} placeholder={humanMode ? 'Message the support team…' : 'Ask me anything…'}
          placeholderTextColor={colors.muted} value={text} onChangeText={setText} multiline />
        <TouchableOpacity style={c.sendBtn} onPress={send} disabled={sending}>
          <Ionicons name="send" size={18} color="#fff" />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const c = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  statusTxt: { flex: 1, color: colors.subtitle, fontSize: 11.5 },
  row: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  rowMe: { justifyContent: 'flex-end' },
  rowThem: { justifyContent: 'flex-start', alignItems: 'flex-end' },
  bubble: { paddingHorizontal: 13, paddingVertical: 9, borderRadius: 17 },
  bubMe: { backgroundColor: '#7c3aed', borderBottomRightRadius: 5 },
  bubBot: { backgroundColor: 'rgba(255,255,255,0.08)', borderBottomLeftRadius: 5 },
  bubStaff: { backgroundColor: 'rgba(139,92,246,0.22)', borderWidth: 1, borderColor: 'rgba(139,92,246,0.4)', borderBottomLeftRadius: 5 },
  bubTxt: { color: '#f1edff', fontSize: 13.5, lineHeight: 20 },
  staffName: { color: '#c4b5fd', fontSize: 10, fontWeight: '800', marginBottom: 3 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 7 },
  mini: { backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', borderRadius: 50, paddingHorizontal: 11, paddingVertical: 6 },
  miniTxt: { color: colors.subtitle, fontSize: 11.5, fontWeight: '700' },
  miniHuman: { backgroundColor: 'rgba(168,85,247,0.18)', borderColor: 'rgba(168,85,247,0.45)' },
  miniHumanTxt: { color: '#c4b5fd' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingLeft: 34, marginBottom: 10 },
  chip: { backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: 50, paddingHorizontal: 12, paddingVertical: 7 },
  chipTxt: { color: '#cdc6e8', fontSize: 12, fontWeight: '700' },
  chipHuman: { backgroundColor: 'rgba(168,85,247,0.16)', borderColor: 'rgba(168,85,247,0.4)' },
  sysRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginVertical: 8 },
  sysLine: { flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.07)' },
  sysTxt: { color: '#6c648c', fontSize: 10.5, fontWeight: '700' },
  historyLink: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 7, marginBottom: 10, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  historyTxt: { color: colors.subtitle, fontSize: 12, fontWeight: '700' },
  historyDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#ec4899' },
  prevWrap: { marginBottom: 12, gap: 6 },
  prevHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 9 },
  prevHeadTxt: { color: colors.subtitle, fontSize: 12, fontWeight: '700' },
  prevItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  prevDate: { color: colors.subtitle, fontSize: 12, fontWeight: '700' },
  prevTxt: { flex: 1, color: colors.textDim || '#cdc6e8', fontSize: 12.5 },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.06)' },
  chatInput: { flex: 1, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 22, paddingHorizontal: 15, paddingVertical: 10, color: '#fff', fontSize: 14, maxHeight: 110, borderWidth: 1, borderColor: 'rgba(139,92,246,0.25)' },
  sendBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#7c3aed', alignItems: 'center', justifyContent: 'center' },
});
