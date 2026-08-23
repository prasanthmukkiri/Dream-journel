import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, StyleSheet, FlatList, TextInput,
  TouchableOpacity, KeyboardAvoidingView, Platform, Alert, Modal, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getMessages, sendMessage, deleteMessage, clearChat, markThreadRead, blockUser, reportConversation } from '../services/api';
import { connectSocket, getSocket, onSocket, emitSocket } from '../services/socket';
import { colors, fontSize, spacing, borderRadius } from '../utils/theme';

// Kept in step with REPORT_CATEGORIES in backend/src/routes/messages.js and the
// picker on web. Child safety is listed on its own so those reports can be
// triaged first rather than buried inside "something else".
const REPORT_REASONS = [
  ['harassment',   'Harassment or bullying'],
  ['spam',         'Spam or a scam'],
  ['sexual',       'Sexual content'],
  ['child_safety', 'Child safety concern'],
  ['violence',     'Threat or violence'],
  ['other',        'Something else'],
];
import haptics from '../utils/haptics';
import { readCache, writeCache } from '../utils/dataCache';

const GRAD = [['#1e40af','#7c3aed'],['#6d28d9','#ec4899'],['#0e7490','#1d4ed8'],['#7c3aed','#db2777']];

const QUICK_REPLIES = [
  'That dream sounds wild! 😮',
  'I dreamt of water too!',
  'What did it feel like?',
  'So strange we matched on this',
];

export default function ChatScreen({ route, navigation }) {
  const { match } = route.params || {};
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [peerOnline, setPeerOnline] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [seen, setSeen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportNote, setReportNote] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportErr, setReportErr] = useState(null);
  const [loading, setLoading] = useState(true);
  const flatRef = useRef(null);
  const typingTimer = useRef(null);
  const lastTypingSent = useRef(0);
  const grad = GRAD[0];

  const peerId = match?.matched_user_id;

  // Load real conversation history (keeps the system intro line on top)
  useEffect(() => {
    if (!peerId) { setLoading(false); return; }
    let cancelled = false;
    const cacheKey = `chat:${peerId}`;
    // Instant render from the last-loaded copy of this chat (survives app restarts).
    readCache(cacheKey).then((cached) => {
      if (cancelled || !Array.isArray(cached) || !cached.length) return;
      setMessages((prev) => (prev.length ? prev : cached)); // don't clobber fresh data if it beat us
      setLoading(false);
      setTimeout(() => flatRef.current?.scrollToEnd({ animated: false }), 60);
    });
    markThreadRead(peerId).catch(() => {}); // clear the unread badge for this chat
    getMessages(peerId).then(({ data }) => {
      if (cancelled) return;
      const hist = (data.messages || []).map(m => ({ id: m.id, text: m.content, mine: m.is_mine, ts: m.created_at }));
      setMessages(hist);
      writeCache(cacheKey, hist);
      setTimeout(() => flatRef.current?.scrollToEnd({ animated: false }), 120);
    }).catch(() => {}).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [peerId]);

  // Keep the cache in sync with live changes (sends, receives, deletes) so the
  // next open shows the very latest instantly.
  useEffect(() => {
    if (peerId && !loading) writeCache(`chat:${peerId}`, messages.filter((m) => !String(m.id).startsWith('tmp_')));
  }, [messages, peerId, loading]);

  // Real-time: incoming messages, typing, read receipts, presence
  useEffect(() => {
    if (!peerId) return;
    let offs = [];
    (async () => {
      await connectSocket();
      // initial presence
      const sock = getSocket();
      if (sock) sock.emit('presence:get', { userId: peerId }, (r) => setPeerOnline(!!r?.online));
      // tell the peer we've read the thread
      emitSocket('dm:read', { peer: peerId });

      offs.push(onSocket('dm:new', (m) => {
        if (m.sender_id !== peerId) return;
        setMessages(p => [...p, { id: m.id, text: m.content, mine: false, ts: m.created_at }]);
        setPeerTyping(false);
        emitSocket('dm:read', { peer: peerId }); // we're looking at it
        setTimeout(() => flatRef.current?.scrollToEnd({ animated: true }), 80);
      }));
      offs.push(onSocket('dm:typing', ({ from }) => {
        if (from !== peerId) return;
        setPeerTyping(true);
        clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setPeerTyping(false), 3500);
      }));
      offs.push(onSocket('dm:read', ({ by }) => { if (by === peerId) setSeen(true); }));
      offs.push(onSocket('dm:deleted', ({ id, from }) => { if (from === peerId) setMessages(p => p.filter(m => m.id !== id)); }));
      offs.push(onSocket('dm:cleared', ({ from }) => { if (from === peerId) setMessages([]); }));
      offs.push(onSocket('presence', ({ userId, online }) => { if (userId === peerId) setPeerOnline(online); }));
    })();
    return () => { offs.forEach(f => f && f()); clearTimeout(typingTimer.current); };
  }, [peerId]);

  const onType = (v) => {
    setInput(v);
    const now = Date.now();
    if (peerId && now - lastTypingSent.current > 1500) { lastTypingSent.current = now; emitSocket('dm:typing', { to: peerId }); }
  };

  const send = async (text) => {
    const t = (text || '').trim();
    if (!t) return;
    haptics.light();
    const optimistic = { id: 'tmp_' + Date.now(), text: t, mine: true, ts: new Date().toISOString() };
    setMessages(p => [...p, optimistic]);
    setSeen(false);
    setInput('');
    setTimeout(() => flatRef.current?.scrollToEnd({ animated: true }), 100);
    if (!peerId) return; // no peer id available — leave as local echo
    try {
      const { data } = await sendMessage(peerId, t);
      setMessages(p => p.map(m => m.id === optimistic.id
        ? { id: data.message.id, text: data.message.content, mine: true, ts: data.message.created_at }
        : m));
    } catch (e) {
      // Don't fake success — drop the optimistic bubble, restore the text, tell the user.
      setMessages(p => p.filter(m => m.id !== optimistic.id));
      setInput(t);
      Alert.alert('Message not sent', e?.response?.data?.error || 'Please check your connection and try again.');
    }
  };

  // Long-press your own message to unsend it (removes it for both sides).
  const onMessagePress = (item) => {
    if (!item.mine || String(item.id).startsWith('tmp_')) return;
    Alert.alert('Delete message', 'Unsend this message for everyone?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        setMessages(p => p.filter(m => m.id !== item.id)); // optimistic
        try { await deleteMessage(peerId, item.id); } catch (_) {}
      } },
    ]);
  };

  // Clear the whole conversation (from the header menu). Clears MY view only.
  const onClearChat = () => {
    setMenuOpen(false);
    Alert.alert('Clear chat', 'Clear all messages in this conversation for you?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: async () => {
        setMessages([]);
        try { await clearChat(peerId); } catch (_) {}
      } },
    ]);
  };

  const onBlock = () => {
    setMenuOpen(false);
    if (!peerId) return;
    Alert.alert(`Block @${match?.matched_username || 'user'}?`, 'They won\'t be able to message you, and this chat will be hidden.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: async () => {
        // Only leave the chat once the block actually succeeded. Closing the
        // screen after a failed request tells someone they are protected when
        // nothing happened.
        try {
          await blockUser(peerId);
        } catch (e) {
          Alert.alert("Couldn't block", e?.response?.data?.error || 'Please check your connection and try again.');
          return;
        }
        navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs');
      } },
    ]);
  };

  const onReport = () => {
    setMenuOpen(false);
    if (!peerId) return;
    setReportNote('');
    setReportErr(null);
    setReportOpen(true);
  };

  const submitReport = async (category) => {
    if (reportBusy) return;
    setReportBusy(true);
    setReportErr(null);
    try {
      await reportConversation(peerId, category, reportNote.trim());
      haptics.success();
      setReportOpen(false);
      Alert.alert('Report sent', 'Our moderators can see this conversation and will review it. You can block this person as well if you want to.');
    } catch (e) {
      // Never claim a report was filed when it was not — someone reporting
      // harassment would walk away believing they are protected.
      haptics.error();
      setReportErr(e?.response?.data?.error || 'Report not sent. Please check your connection and try again.');
    } finally {
      setReportBusy(false);
    }
  };

  const formatTime = (d) => {
    const t = new Date(d);
    return `${t.getHours().toString().padStart(2,'0')}:${t.getMinutes().toString().padStart(2,'0')}`;
  };

  // "Today" / "Yesterday" / "Mon, Jul 14" — date dividers between message days
  // (mirrors the web chat exactly).
  const dayLabel = (d) => {
    const dt = new Date(d), now = new Date();
    const yd = new Date(now); yd.setDate(now.getDate() - 1);
    if (dt.toDateString() === now.toDateString()) return 'Today';
    if (dt.toDateString() === yd.toDateString()) return 'Yesterday';
    const opts = { weekday: 'short', month: 'short', day: 'numeric' };
    if (dt.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
    return dt.toLocaleDateString(undefined, opts);
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs')} style={s.back}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <LinearGradient colors={grad} style={s.headerAvatar} start={{x:0,y:0}} end={{x:1,y:1}}>
          <Text style={s.headerAvatarText}>{(match?.matched_username||'?')[0].toUpperCase()}</Text>
        </LinearGradient>
        <View style={s.headerInfo}>
          <Text style={s.headerName}>{match?.matched_username || 'Dream Match'}</Text>
          <Text style={s.headerSub}>
            {peerTyping ? 'typing…' : peerOnline ? 'Online' : 'Offline'}
          </Text>
        </View>
        <View style={[s.onlineIndicator, { backgroundColor: peerOnline ? '#34d399' : '#4b5563' }]} />
        <TouchableOpacity onPress={() => setMenuOpen(true)} style={s.headerMenu} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="ellipsis-vertical" size={20} color={colors.subtitle} />
        </TouchableOpacity>
      </View>

      {/* Header action menu */}
      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <TouchableOpacity style={s.menuOverlay} activeOpacity={1} onPress={() => setMenuOpen(false)}>
          <View style={s.menuCard}>
            <TouchableOpacity style={s.menuItem} onPress={onClearChat}>
              <Ionicons name="trash-outline" size={20} color={colors.text} />
              <Text style={s.menuTxt}>Clear chat</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.menuItem} onPress={onReport}>
              <Ionicons name="flag-outline" size={20} color="#f59e0b" />
              <Text style={[s.menuTxt, { color: '#f59e0b' }]}>Report conversation</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.menuItem} onPress={onBlock}>
              <Ionicons name="ban-outline" size={20} color="#f87171" />
              <Text style={[s.menuTxt, { color: '#f87171' }]}>Block user</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.menuItem, s.menuCancel]} onPress={() => setMenuOpen(false)}>
              <Text style={[s.menuTxt, { color: colors.subtitle, marginLeft: 0 }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Report reasons. Picking one sends the report, so the optional note sits
          above them - by the time you choose a reason you are done typing. */}
      <Modal visible={reportOpen} transparent animationType="fade" onRequestClose={() => setReportOpen(false)}>
        <View style={s.menuOverlay}>
          <View style={s.menuCard}>
            <Text style={s.reportTitle}>Report this conversation</Text>
            <Text style={s.reportSub}>
              Moderators will be able to read the recent messages between you and @{match?.matched_username || 'this person'}.
            </Text>

            <TextInput
              style={s.reportNote}
              value={reportNote}
              onChangeText={setReportNote}
              placeholder="Anything else we should know? (optional)"
              placeholderTextColor="rgba(255,255,255,0.28)"
              maxLength={500}
              multiline
              editable={!reportBusy}
            />

            <Text style={s.reportPrompt}>WHAT IS HAPPENING?</Text>
            {REPORT_REASONS.map(([key, label]) => (
              <TouchableOpacity
                key={key}
                style={[s.menuItem, reportBusy && { opacity: 0.45 }]}
                disabled={reportBusy}
                onPress={() => submitReport(key)}
                activeOpacity={0.75}
              >
                <Ionicons name="flag-outline" size={18} color="#f59e0b" />
                <Text style={s.menuTxt}>{label}</Text>
              </TouchableOpacity>
            ))}

            {reportBusy ? <ActivityIndicator color="#f59e0b" style={{ marginVertical: 10 }} /> : null}
            {reportErr ? <Text style={s.reportErr}>{reportErr}</Text> : null}

            <TouchableOpacity style={[s.menuItem, s.menuCancel]} disabled={reportBusy} onPress={() => setReportOpen(false)}>
              <Text style={[s.menuTxt, { color: colors.subtitle, marginLeft: 0 }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <FlatList
          ref={flatRef}
          data={messages}
          keyExtractor={i => i.id}
          contentContainerStyle={[s.list, messages.length > 0 && s.listAnchor]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="none"
          ListEmptyComponent={loading ? <View style={s.loadingWrap}><ActivityIndicator color={colors.glow} /></View> : null}
          ListFooterComponent={
            <View>
              {peerTyping && (
                <View style={[s.bubbleRow]}>
                  <View style={[s.bubble, s.bubbleTheirs, { paddingVertical: 10 }]}>
                    <Text style={s.typingDots}>● ● ●</Text>
                  </View>
                </View>
              )}
              {seen && !peerTyping && messages.length > 0 && messages[messages.length - 1].mine && (
                <Text style={s.seenLabel}>Seen ✓✓</Text>
              )}
            </View>
          }
          renderItem={({ item, index }) => {
            if (item.system) return (
              <View style={s.systemMsg}>
                <Ionicons name="sparkles" size={14} color="#22d3ee" />
                <Text style={s.systemText}>{item.text}</Text>
              </View>
            );
            // Date divider whenever the day changes from the previous message.
            const prev = messages[index - 1];
            const showDay = item.ts && (!prev || !prev.ts || dayLabel(prev.ts) !== dayLabel(item.ts));
            return (
              <View>
              {showDay ? (
                <View style={s.dayRow}>
                  <View style={s.dayLine} />
                  <Text style={s.dayText}>{dayLabel(item.ts)}</Text>
                  <View style={s.dayLine} />
                </View>
              ) : null}
              <TouchableOpacity
                style={[s.bubbleRow, item.mine && s.bubbleRowMine]}
                activeOpacity={item.mine ? 0.7 : 1}
                onLongPress={() => onMessagePress(item)}
                delayLongPress={300}
              >
                {!item.mine && (
                  <LinearGradient colors={grad} style={s.bubbleAvatar} start={{x:0,y:0}} end={{x:1,y:1}}>
                    <Text style={s.bubbleAvatarText}>{(match?.matched_username||'?')[0].toUpperCase()}</Text>
                  </LinearGradient>
                )}
                {item.mine ? (
                  <LinearGradient colors={['#7c3aed', '#9333ea']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.bubble, s.bubbleMine]}>
                    <Text style={s.bubbleText}>{item.text}</Text>
                    <Text style={s.bubbleTime}>{formatTime(item.ts)}</Text>
                  </LinearGradient>
                ) : (
                  <View style={[s.bubble, s.bubbleTheirs]}>
                    <Text style={s.bubbleText}>{item.text}</Text>
                    <Text style={s.bubbleTime}>{formatTime(item.ts)}</Text>
                  </View>
                )}
              </TouchableOpacity>
              </View>
            );
          }}
        />

        {/* Quick replies — icebreakers shown only once history has loaded AND it's empty */}
        {!loading && messages.length === 0 && (
          <View style={s.quickRow}>
            {QUICK_REPLIES.map((r, i) => (
              <TouchableOpacity key={i} style={s.quickBtn} onPress={() => send(r)}>
                <Text style={s.quickText}>{r}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Input */}
        <View style={s.inputRow}>
          <TextInput
            style={s.input}
            placeholder="Message..."
            placeholderTextColor={colors.subtitle}
            value={input}
            onChangeText={onType}
            onSubmitEditing={() => send(input)}
            returnKeyType="send"
            multiline
          />
          <TouchableOpacity
            style={[s.sendBtn, !input.trim() && s.sendBtnDisabled]}
            onPress={() => send(input)}
            disabled={!input.trim()}
          >
            <LinearGradient colors={['#7c3aed','#ec4899']} style={s.sendBtnInner} start={{x:0,y:0}} end={{x:1,y:0}}>
              <Ionicons name="send" size={18} color="#fff" />
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: spacing.md, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: 'rgba(139,92,246,0.2)',
    backgroundColor: colors.background,
  },
  back: { padding: 4 },
  headerMenu: { padding: 4, marginLeft: 4 },
  loadingWrap: { paddingTop: 40, alignItems: 'center' },
  menuOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  menuCard: { backgroundColor: '#141024', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingVertical: 8, paddingBottom: Platform.OS === 'ios' ? 34 : 16 },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 22, paddingVertical: 16 },
  menuTxt: { color: '#f5f3ff', fontSize: 16, fontWeight: '600' },
  menuCancel: { justifyContent: 'center', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)', marginTop: 4 },
  reportTitle: { color: '#f5f3ff', fontSize: 17, fontWeight: '800', paddingHorizontal: 22, paddingTop: 16 },
  reportSub: { color: colors.subtitle, fontSize: 13, lineHeight: 19, paddingHorizontal: 22, paddingTop: 6, paddingBottom: 12 },
  reportNote: {
    marginHorizontal: 22, marginBottom: 12, minHeight: 64, maxHeight: 120,
    backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)', color: '#f5f3ff', fontSize: 14,
    paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, textAlignVertical: 'top',
  },
  reportPrompt: { color: colors.subtitle, fontSize: 11, fontWeight: '800', letterSpacing: 0.7, paddingHorizontal: 22, paddingBottom: 4 },
  reportErr: { color: '#f87171', fontSize: 13, paddingHorizontal: 22, paddingBottom: 6 },
  headerAvatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', shadowColor: '#7c3aed', shadowOpacity: 0.6, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 6 },
  headerAvatarText: { color: '#fff', fontWeight: '800', fontSize: 18 },
  headerInfo: { flex: 1 },
  headerName: { color: colors.text, fontSize: fontSize.md, fontWeight: '800' },
  headerSub: { color: '#22d3ee', fontSize: 11, marginTop: 2 },
  onlineIndicator: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#22d3ee' },
  list: { paddingHorizontal: spacing.md, paddingVertical: spacing.md, gap: 8 },
  listAnchor: { flexGrow: 1, justifyContent: 'flex-end' }, // keep messages pinned to the bottom (no jump-to-top)
  systemMsg: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8,
    backgroundColor: 'rgba(34,211,238,0.08)', borderRadius: borderRadius.lg,
    padding: 12, marginBottom: 8, borderWidth: 1, borderColor: 'rgba(34,211,238,0.2)',
  },
  systemText: { color: '#22d3ee', fontSize: 12, flex: 1, lineHeight: 18 },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 12, paddingHorizontal: 4 },
  dayLine: { flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.08)' },
  dayText: { color: '#6f688c', fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  bubbleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  bubbleRowMine: { flexDirection: 'row-reverse' },
  bubbleAvatar: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  bubbleAvatarText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  bubble: { maxWidth: '72%', borderRadius: 18, padding: 12, paddingHorizontal: 14 },
  bubbleMine: { backgroundColor: '#5b21b6', borderBottomRightRadius: 4 },
  bubbleTheirs: { backgroundColor: 'rgba(255,255,255,0.08)', borderBottomLeftRadius: 4, borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)' },
  bubbleText: { color: '#fff', fontSize: fontSize.md, lineHeight: 22 },
  bubbleTime: { color: 'rgba(255,255,255,0.4)', fontSize: 10, marginTop: 4, alignSelf: 'flex-end' },
  typingDots: { color: 'rgba(255,255,255,0.5)', fontSize: 10, letterSpacing: 2 },
  seenLabel: { color: '#22d3ee', fontSize: 11, alignSelf: 'flex-end', marginRight: 4, marginTop: 2 },
  quickRow: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 8,
    paddingHorizontal: spacing.md, paddingBottom: 8,
  },
  quickBtn: {
    backgroundColor: 'rgba(139,92,246,0.12)', borderRadius: borderRadius.full,
    paddingHorizontal: 12, paddingVertical: 7,
    borderWidth: 1, borderColor: 'rgba(139,92,246,0.3)',
  },
  quickText: { color: colors.accent, fontSize: 12 },
  inputRow: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 10,
    paddingHorizontal: spacing.md, paddingBottom: Platform.OS === 'ios' ? 28 : 16, paddingTop: 10,
    borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.06)',
  },
  input: {
    flex: 1, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 24,
    paddingHorizontal: 16, paddingVertical: 12,
    color: colors.text, fontSize: fontSize.md,
    borderWidth: 1, borderColor: 'rgba(139,92,246,0.2)',
    maxHeight: 100,
  },
  sendBtn: { borderRadius: 22, overflow: 'hidden', shadowColor: '#a855f7', shadowOpacity: 0.5, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 8 },
  sendBtnDisabled: { opacity: 0.4 },
  sendBtnInner: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
