import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, FlatList, TextInput, TouchableOpacity, ActivityIndicator,
  KeyboardAvoidingView, Platform, RefreshControl, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  adminSupportThreads, adminSupportThread, adminSupportReply, adminSupportEnd,
  adminStaffMessages, adminStaffSend,
} from '../../services/api';
import { colors } from '../../utils/theme';
import InternalChat from './InternalChat';
import ErrorRetry from '../../components/ErrorRetry';
import { onSocket } from '../../services/socket';

export default function AdminChat({ showTeam = true }) {
  const [seg, setSeg] = useState('users'); // users | staff | team
  const [thread, setThread] = useState(null); // selected support thread {user_id, username}

  const SEGS = showTeam
    ? [['users', 'Support'], ['staff', 'Staff room'], ['team', 'Team']]
    : [['users', 'Support'], ['staff', 'Staff room']];

  return (
    <View style={s.root}>
      <View style={s.segRow}>
        {SEGS.map(([k, label]) => (
          <TouchableOpacity key={k} style={[s.seg, seg === k && s.segActive]} onPress={() => { setSeg(k); setThread(null); }} activeOpacity={0.8}>
            <Text style={[s.segTxt, seg === k && s.segTxtActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {seg === 'team' ? (
        <InternalChat canAssignTask={true} />
      ) : seg === 'staff' ? (
        <Conversation
          fetchMessages={adminStaffMessages}
          sendMessage={adminStaffSend}
          isStaff
          liveEvent="staff:new"
        />
      ) : thread ? (
        <Conversation
          title={`@${thread.username}`}
          onBack={() => setThread(null)}
          fetchMessages={() => adminSupportThread(thread.user_id)}
          sendMessage={(body) => adminSupportReply(thread.user_id, body)}
          onEnd={() => adminSupportEnd(thread.user_id)}
          liveEvent="support:new"
        />
      ) : (
        <ThreadList onOpen={setThread} />
      )}
    </View>
  );
}

function ThreadList({ onOpen }) {
  const [threads, setThreads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState(false);
  const loadThreads = useCallback(async () => {
    try { const { data } = await adminSupportThreads(); setThreads(data.threads || []); setErr(false); } catch (_) { setErr(true); } finally { setLoading(false); setRefreshing(false); }
  }, []);
  useEffect(() => {
    loadThreads();
    const t = setInterval(loadThreads, 10000); // fallback refresh
    const off = onSocket('support:new', loadThreads); // instant on new support message
    return () => { clearInterval(t); off && off(); };
  }, [loadThreads]);

  if (loading) return <View style={s.center}><ActivityIndicator color="#a855f7" /></View>;
  return (
    <FlatList
      data={threads}
      keyExtractor={(t) => t.user_id}
      contentContainerStyle={{ padding: 16, flexGrow: 1 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadThreads(); }} tintColor="#a855f7" />}
      ListEmptyComponent={err ? <ErrorRetry onRetry={() => { setLoading(true); loadThreads(); }} /> : <Text style={s.dim}>No support conversations yet.</Text>}
      renderItem={({ item }) => (
        <TouchableOpacity style={s.threadRow} onPress={() => onOpen(item)} activeOpacity={0.75}>
          <View style={s.avatar}><Text style={s.avatarTxt}>{(item.username || '?')[0].toUpperCase()}</Text></View>
          <View style={{ flex: 1 }}>
            <Text style={s.threadName} numberOfLines={1}>@{item.username}</Text>
            <Text style={s.threadLast} numberOfLines={1}>{item.last_sender === 'admin' ? 'You: ' : ''}{item.last_body}</Text>
          </View>
          {Number(item.unread) > 0 && <View style={s.unread}><Text style={s.unreadTxt}>{item.unread}</Text></View>}
        </TouchableOpacity>
      )}
    />
  );
}

function Conversation({ title, onBack, fetchMessages, sendMessage, onEnd, isStaff, liveEvent }) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [sessionStatus, setSessionStatus] = useState('none'); // open | closed | none
  const listRef = useRef(null);

  const load = useCallback(async () => {
    try { const { data } = await fetchMessages(); setMessages(data.messages || []); if (data.sessionStatus) setSessionStatus(data.sessionStatus); } catch (_) {} finally { setLoading(false); }
  }, []);

  const endChat = () => {
    if (!onEnd) return;
    Alert.alert('End chat', 'End this conversation? The user is told it was closed and can start a fresh one.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'End chat', style: 'destructive', onPress: async () => { try { await onEnd(); setSessionStatus('closed'); } catch (_) {} } },
    ]);
  };
  useEffect(() => {
    load();
    const t = setInterval(load, 6000); // fallback poll
    const off = liveEvent ? onSocket(liveEvent, load) : null; // instant on new message
    // The user (or another agent) ended the chat → refresh so status flips to Ended.
    const offClosed = onSocket('support:closed', load);
    return () => { clearInterval(t); off && off(); offClosed && offClosed(); };
  }, [load]);

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setText(''); setSending(true);
    try {
      const { data } = await sendMessage(body);
      setMessages((m) => [...m, data.message]);
      setSessionStatus('open'); // replying (re)opens the live conversation
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (_) { setText(body); } finally { setSending(false); }
  };

  const mine = (m) => isStaff ? false : m.sender === 'admin';

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      {(title || onBack) && (
        <View style={s.convHead}>
          {onBack && <TouchableOpacity onPress={onBack}><Ionicons name="chevron-back" size={22} color="#fff" /></TouchableOpacity>}
          <Text style={s.convTitle}>{title || 'Staff room'}</Text>
          {onEnd && sessionStatus === 'open' ? (
            <TouchableOpacity onPress={endChat} style={{ marginLeft: 'auto' }}>
              <Text style={{ color: '#f87171', fontSize: 13, fontWeight: '800' }}>End chat</Text>
            </TouchableOpacity>
          ) : onEnd && sessionStatus === 'closed' ? (
            <Text style={{ marginLeft: 'auto', color: '#9a93bd', fontSize: 12, fontWeight: '700' }}>● Ended</Text>
          ) : null}
        </View>
      )}
      {loading ? <View style={s.center}><ActivityIndicator color="#a855f7" /></View> : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={<Text style={s.dim}>No messages yet.</Text>}
          renderItem={({ item }) => (
            <View style={[s.bubbleRow, mine(item) ? s.rowRight : s.rowLeft]}>
              <View style={[s.bubble, mine(item) ? s.bubbleMine : s.bubbleOther]}>
                {isStaff && <Text style={s.bubbleAuthor}>@{item.admin_username || 'staff'}</Text>}
                <Text style={s.bubbleTxt}>{item.body}</Text>
              </View>
            </View>
          )}
        />
      )}
      <View style={s.inputBar}>
        <TextInput style={s.input} placeholder={isStaff ? 'Message staff…' : 'Reply…'} placeholderTextColor={colors.muted} value={text} onChangeText={setText} multiline />
        <TouchableOpacity style={s.sendBtn} onPress={send} disabled={sending}>
          <Ionicons name="send" size={18} color="#fff" />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  dim: { color: colors.subtitle, fontSize: 13, textAlign: 'center', marginTop: 30 },
  segRow: { flexDirection: 'row', gap: 8, padding: 16, paddingBottom: 8 },
  seg: { flex: 1, paddingVertical: 9, borderRadius: 12, alignItems: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  segActive: { backgroundColor: 'rgba(139,92,246,0.25)', borderColor: colors.borderBright },
  segTxt: { color: colors.subtitle, fontWeight: '700', fontSize: 13 },
  segTxtActive: { color: '#fff' },
  threadRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(139,92,246,0.25)', alignItems: 'center', justifyContent: 'center' },
  avatarTxt: { color: '#c4b5fd', fontWeight: '900', fontSize: 16 },
  threadName: { color: '#fff', fontSize: 14, fontWeight: '700' },
  threadLast: { color: colors.subtitle, fontSize: 12, marginTop: 1 },
  unread: { backgroundColor: '#ec4899', borderRadius: 10, minWidth: 20, height: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  unreadTxt: { color: '#fff', fontSize: 11, fontWeight: '800' },
  convHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  convTitle: { color: '#fff', fontSize: 16, fontWeight: '800' },
  bubbleRow: { marginVertical: 4, flexDirection: 'row' },
  rowRight: { justifyContent: 'flex-end' },
  rowLeft: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '80%', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 9 },
  bubbleMine: { backgroundColor: '#7c3aed', borderBottomRightRadius: 4 },
  bubbleOther: { backgroundColor: 'rgba(255,255,255,0.08)', borderBottomLeftRadius: 4 },
  bubbleAuthor: { color: '#c4b5fd', fontSize: 11, fontWeight: '700', marginBottom: 2 },
  bubbleTxt: { color: '#fff', fontSize: 14, lineHeight: 19 },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.hairline },
  input: { flex: 1, backgroundColor: colors.card, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, color: '#fff', maxHeight: 100, borderWidth: 1, borderColor: colors.border },
  sendBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#7c3aed', alignItems: 'center', justifyContent: 'center' },
});
