import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, StyleSheet, FlatList, TextInput,
  TouchableOpacity, KeyboardAvoidingView, Platform,
  SafeAreaView,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getMessages, sendMessage } from '../services/api';
import { connectSocket, getSocket, onSocket, emitSocket } from '../services/socket';
import { colors, fontSize, spacing, borderRadius } from '../utils/theme';
import haptics from '../utils/haptics';

const GRAD = [['#1e40af','#7c3aed'],['#6d28d9','#ec4899'],['#0e7490','#1d4ed8'],['#7c3aed','#db2777']];

const QUICK_REPLIES = [
  'That dream sounds wild! 😮',
  'I dreamt of water too!',
  'What did it feel like?',
  'So strange we matched on this',
];

export default function ChatScreen({ route, navigation }) {
  const { match } = route.params || {};
  const [messages, setMessages] = useState([
    {
      id: 'sys1', system: true,
      text: `You and ${match?.matched_username || 'this dreamer'} shared similar dreams last night. ${Math.round((match?.similarity_score||0)*100)}% match!`,
    },
  ]);
  const [input, setInput] = useState('');
  const [peerOnline, setPeerOnline] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [seen, setSeen] = useState(false);
  const flatRef = useRef(null);
  const typingTimer = useRef(null);
  const lastTypingSent = useRef(0);
  const grad = GRAD[0];

  const peerId = match?.matched_user_id;

  // Load real conversation history (keeps the system intro line on top)
  useEffect(() => {
    if (!peerId) return;
    getMessages(peerId).then(({ data }) => {
      const hist = (data.messages || []).map(m => ({ id: m.id, text: m.content, mine: m.is_mine, ts: m.created_at }));
      setMessages(prev => [prev[0], ...hist]);
      setTimeout(() => flatRef.current?.scrollToEnd({ animated: false }), 120);
    }).catch(() => {});
  }, [peerId]);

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
    } catch (_) {}
  };

  const formatTime = (d) => {
    const t = new Date(d);
    return `${t.getHours().toString().padStart(2,'0')}:${t.getMinutes().toString().padStart(2,'0')}`;
  };

  return (
    <SafeAreaView style={s.safe}>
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
            {peerTyping ? 'typing…' : peerOnline ? 'Online' : `${Math.round((match?.similarity_score||0)*100)}% dream match`}
          </Text>
        </View>
        <View style={[s.onlineIndicator, { backgroundColor: peerOnline ? '#34d399' : '#4b5563' }]} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <FlatList
          ref={flatRef}
          data={messages}
          keyExtractor={i => i.id}
          contentContainerStyle={s.list}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() => flatRef.current?.scrollToEnd({ animated: false })}
          ListFooterComponent={
            <View>
              {peerTyping && (
                <View style={[s.bubbleRow]}>
                  <View style={[s.bubble, s.bubbleTheirs, { paddingVertical: 10 }]}>
                    <Text style={s.typingDots}>● ● ●</Text>
                  </View>
                </View>
              )}
              {seen && !peerTyping && messages.length > 1 && messages[messages.length - 1].mine && (
                <Text style={s.seenLabel}>Seen ✓✓</Text>
              )}
            </View>
          }
          renderItem={({ item }) => {
            if (item.system) return (
              <View style={s.systemMsg}>
                <Ionicons name="sparkles" size={14} color="#22d3ee" />
                <Text style={s.systemText}>{item.text}</Text>
              </View>
            );
            return (
              <View style={[s.bubbleRow, item.mine && s.bubbleRowMine]}>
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
              </View>
            );
          }}
        />

        {/* Quick replies */}
        <View style={s.quickRow}>
          {QUICK_REPLIES.map((r, i) => (
            <TouchableOpacity key={i} style={s.quickBtn} onPress={() => send(r)}>
              <Text style={s.quickText}>{r}</Text>
            </TouchableOpacity>
          ))}
        </View>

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
  headerAvatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', shadowColor: '#7c3aed', shadowOpacity: 0.6, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 6 },
  headerAvatarText: { color: '#fff', fontWeight: '800', fontSize: 18 },
  headerInfo: { flex: 1 },
  headerName: { color: colors.text, fontSize: fontSize.md, fontWeight: '800' },
  headerSub: { color: '#22d3ee', fontSize: 11, marginTop: 2 },
  onlineIndicator: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#22d3ee' },
  list: { paddingHorizontal: spacing.md, paddingVertical: spacing.md, gap: 8 },
  systemMsg: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8,
    backgroundColor: 'rgba(34,211,238,0.08)', borderRadius: borderRadius.lg,
    padding: 12, marginBottom: 8, borderWidth: 1, borderColor: 'rgba(34,211,238,0.2)',
  },
  systemText: { color: '#22d3ee', fontSize: 12, flex: 1, lineHeight: 18 },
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
