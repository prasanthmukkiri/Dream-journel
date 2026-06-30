import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, FlatList, TextInput, TouchableOpacity, ActivityIndicator,
  KeyboardAvoidingView, Platform, Modal, RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  adminInternalThreads, adminInternalContacts, adminInternalThread,
  adminInternalSend, adminTaskDone,
} from '../../services/api';
import { colors } from '../../utils/theme';
import ErrorRetry from '../../components/ErrorRetry';
import { onSocket } from '../../services/socket';

// Reusable internal staff DM + task view. `canAssignTask` shows the task toggle (admins only).
export default function InternalChat({ canAssignTask = false }) {
  const [peer, setPeer] = useState(null); // { id, username, role }
  if (peer) return <Conversation peer={peer} canAssignTask={canAssignTask} onBack={() => setPeer(null)} />;
  return <ThreadList onOpen={setPeer} />;
}

function ThreadList({ onOpen }) {
  const [threads, setThreads] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState(false);
  const [picker, setPicker] = useState(false);

  const load = useCallback(async () => {
    try {
      const [t, c] = await Promise.all([adminInternalThreads(), adminInternalContacts()]);
      setThreads(t.data.threads || []);
      setContacts(c.data.contacts || []);
      setErr(false);
    } catch (_) { setErr(true); } finally { setLoading(false); setRefreshing(false); }
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 10000); // fallback refresh
    const off = onSocket('internal:new', load); // instant on new DM/task
    return () => { clearInterval(t); off && off(); };
  }, [load]);

  if (loading) return <View style={s.center}><ActivityIndicator color="#a855f7" /></View>;

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={threads}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ padding: 16, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor="#a855f7" />}
        ListEmptyComponent={err ? <ErrorRetry onRetry={() => { setLoading(true); load(); }} /> : <Text style={s.dim}>No conversations yet. Tap + to start one.</Text>}
        renderItem={({ item }) => (
          <TouchableOpacity style={s.row} onPress={() => onOpen(item)} activeOpacity={0.75}>
            <View style={[s.avatar, item.role === 'manager' ? s.avMgr : s.avAdm]}>
              <Text style={s.avatarTxt}>{(item.username || '?')[0].toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.name}>@{item.username} <Text style={s.role}>· {item.role}</Text></Text>
              <Text style={s.last} numberOfLines={1}>{item.last_body}</Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 3 }}>
              {Number(item.unread) > 0 && <View style={s.badge}><Text style={s.badgeTxt}>{item.unread}</Text></View>}
              {Number(item.open_tasks) > 0 && <View style={s.taskBadge}><Ionicons name="flag" size={9} color="#fff" /><Text style={s.taskBadgeTxt}>{item.open_tasks}</Text></View>}
            </View>
          </TouchableOpacity>
        )}
      />
      <TouchableOpacity style={s.fab} onPress={() => setPicker(true)} activeOpacity={0.85}>
        <Ionicons name="add" size={26} color="#fff" />
      </TouchableOpacity>

      <Modal visible={picker} transparent animationType="slide" onRequestClose={() => setPicker(false)}>
        <View style={s.modalWrap}>
          <View style={s.sheet}>
            <View style={s.handle} />
            <Text style={s.sheetTitle}>Start a chat</Text>
            <FlatList
              data={contacts}
              keyExtractor={(c) => c.id}
              ListEmptyComponent={<Text style={s.dim}>No other staff members yet.</Text>}
              renderItem={({ item }) => (
                <TouchableOpacity style={s.row} onPress={() => { setPicker(false); onOpen(item); }} activeOpacity={0.75}>
                  <View style={[s.avatar, item.role === 'manager' ? s.avMgr : s.avAdm]}><Text style={s.avatarTxt}>{(item.username || '?')[0].toUpperCase()}</Text></View>
                  <View style={{ flex: 1 }}><Text style={s.name}>@{item.username}</Text><Text style={s.role}>{item.role}</Text></View>
                </TouchableOpacity>
              )}
            />
            <TouchableOpacity style={s.closeBtn} onPress={() => setPicker(false)}><Text style={s.closeTxt}>Close</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Conversation({ peer, canAssignTask, onBack }) {
  const [messages, setMessages] = useState([]);
  const [meId, setMeId] = useState(null);
  const [text, setText] = useState('');
  const [asTask, setAsTask] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);

  const load = useCallback(async () => {
    try { const { data } = await adminInternalThread(peer.id); setMessages(data.messages || []); setMeId(data.meId); }
    catch (_) {} finally { setLoading(false); }
  }, [peer.id]);
  useEffect(() => {
    load();
    const t = setInterval(load, 6000); // fallback poll
    const off = onSocket('internal:new', (e) => { if (!e || e.from === peer.id) load(); }); // instant
    return () => { clearInterval(t); off && off(); };
  }, [load]);

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setText('');
    setSending(true);
    try {
      const { data } = await adminInternalSend(peer.id, body, asTask ? 'task' : 'message');
      setMessages((m) => [...m, data.message]);
      setAsTask(false);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (_) { setText(body); } finally { setSending(false); }
  };

  const markDone = async (id) => {
    try { await adminTaskDone(id); setMessages((m) => m.map((x) => x.id === id ? { ...x, task_status: 'done' } : x)); } catch (_) {}
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <View style={s.convHead}>
        <TouchableOpacity onPress={onBack}><Ionicons name="chevron-back" size={22} color="#fff" /></TouchableOpacity>
        <Text style={s.convTitle}>@{peer.username} <Text style={s.role}>· {peer.role}</Text></Text>
      </View>
      {loading ? <View style={s.center}><ActivityIndicator color="#a855f7" /></View> : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16, flexGrow: 1 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={<View style={s.center}><Text style={s.dim}>Say hello 👋</Text></View>}
          renderItem={({ item }) => {
            const mine = item.sender_id === meId;
            const isTask = item.kind === 'task';
            return (
              <View style={[s.bubbleRow, mine ? s.right : s.left]}>
                <View style={[s.bubble, mine ? s.mine : s.other, isTask && s.taskBubble]}>
                  {isTask && (
                    <View style={s.taskHead}>
                      <Ionicons name="flag" size={12} color="#fbbf24" />
                      <Text style={s.taskLabel}>TASK{item.task_status === 'done' ? ' · DONE' : ''}</Text>
                    </View>
                  )}
                  <Text style={s.bubbleTxt}>{item.body}</Text>
                  {isTask && !mine && item.task_status !== 'done' && (
                    <TouchableOpacity style={s.doneBtn} onPress={() => markDone(item.id)}>
                      <Ionicons name="checkmark-circle" size={14} color="#34d399" />
                      <Text style={s.doneTxt}>Mark done</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          }}
        />
      )}
      {canAssignTask && (
        <TouchableOpacity style={s.taskToggle} onPress={() => setAsTask((v) => !v)} activeOpacity={0.8}>
          <Ionicons name={asTask ? 'flag' : 'flag-outline'} size={15} color={asTask ? '#fbbf24' : colors.subtitle} />
          <Text style={[s.taskToggleTxt, asTask && { color: '#fbbf24' }]}>{asTask ? 'Sending as TASK' : 'Send as task'}</Text>
        </TouchableOpacity>
      )}
      <View style={s.inputBar}>
        <TextInput style={s.input} placeholder={asTask ? 'Describe the task…' : 'Message…'} placeholderTextColor={colors.muted} value={text} onChangeText={setText} multiline />
        <TouchableOpacity style={s.sendBtn} onPress={send} disabled={sending}><Ionicons name="send" size={18} color="#fff" /></TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  dim: { color: colors.subtitle, fontSize: 13, textAlign: 'center', marginTop: 30 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avAdm: { backgroundColor: 'rgba(139,92,246,0.3)' },
  avMgr: { backgroundColor: 'rgba(34,211,238,0.3)' },
  avatarTxt: { color: '#fff', fontWeight: '900', fontSize: 16 },
  name: { color: '#fff', fontSize: 14, fontWeight: '700' },
  role: { color: colors.subtitle, fontSize: 11, fontWeight: '600', textTransform: 'capitalize' },
  last: { color: colors.subtitle, fontSize: 12, marginTop: 1 },
  badge: { backgroundColor: '#ec4899', borderRadius: 10, minWidth: 20, height: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  badgeTxt: { color: '#fff', fontSize: 11, fontWeight: '800' },
  taskBadge: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: '#b45309', borderRadius: 8, paddingHorizontal: 5, height: 16 },
  taskBadgeTxt: { color: '#fff', fontSize: 9, fontWeight: '800' },
  fab: { position: 'absolute', right: 18, bottom: 18, width: 52, height: 52, borderRadius: 26, backgroundColor: '#7c3aed', alignItems: 'center', justifyContent: 'center', shadowColor: '#a855f7', shadowOpacity: 0.6, shadowRadius: 12, elevation: 8 },
  modalWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#0e0a1f', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, paddingBottom: 28, maxHeight: '70%', borderWidth: 1, borderColor: colors.border },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)', alignSelf: 'center', marginBottom: 14 },
  sheetTitle: { color: '#fff', fontSize: 18, fontWeight: '900', marginBottom: 8 },
  closeBtn: { alignItems: 'center', paddingVertical: 12, marginTop: 4 },
  closeTxt: { color: colors.subtitle, fontWeight: '700' },
  convHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  convTitle: { color: '#fff', fontSize: 16, fontWeight: '800' },
  bubbleRow: { marginVertical: 4, flexDirection: 'row' },
  right: { justifyContent: 'flex-end' },
  left: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '82%', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 9 },
  mine: { backgroundColor: '#7c3aed', borderBottomRightRadius: 4 },
  other: { backgroundColor: 'rgba(255,255,255,0.08)', borderBottomLeftRadius: 4 },
  taskBubble: { borderWidth: 1, borderColor: 'rgba(251,191,36,0.5)' },
  taskHead: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 3 },
  taskLabel: { color: '#fbbf24', fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  bubbleTxt: { color: '#fff', fontSize: 14, lineHeight: 19 },
  doneBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 7, backgroundColor: 'rgba(52,211,153,0.15)', borderRadius: 8, paddingVertical: 5, paddingHorizontal: 8, alignSelf: 'flex-start' },
  doneTxt: { color: '#34d399', fontSize: 12, fontWeight: '700' },
  taskToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 6 },
  taskToggleTxt: { color: colors.subtitle, fontSize: 12, fontWeight: '700' },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.hairline },
  input: { flex: 1, backgroundColor: colors.card, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, color: '#fff', maxHeight: 100, borderWidth: 1, borderColor: colors.border },
  sendBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#7c3aed', alignItems: 'center', justifyContent: 'center' },
});
