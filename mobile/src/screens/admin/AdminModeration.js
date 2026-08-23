import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Alert, RefreshControl, Image, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { adminGetReports, adminDismissReport, adminRemoveReportedDream, adminRemoveReportedComment, adminRemoveAndBan } from '../../services/api';
import { colors } from '../../utils/theme';
import ErrorRetry from '../../components/ErrorRetry';

const FILTERS = [['pending', 'Pending'], ['reviewed', 'Reviewed'], ['actioned', 'Actioned'], ['all', 'All']];

// A report is about a dream, a comment, a DM conversation, or an account.
// Anything without a dream or comment used to be labelled "Dream", which
// offered moderators takedown actions for content that does not exist.
const KIND_LABEL = { comment: 'Comment', dream: 'Dream', message: 'Messages', user: 'Account' };
const KIND_ICON  = { comment: 'chatbubble', dream: 'cloud', message: 'mail', user: 'person' };

export default function AdminModeration() {
  const [status, setStatus] = useState('pending');
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [loadErr, setLoadErr] = useState(false);

  const load = useCallback(async (st) => {
    setLoading(true); setLoadErr(false);
    try { const { data } = await adminGetReports(st, 1); setReports(data.reports || []); setPage(1); setHasMore(!!data.hasMore); }
    catch (_) { setLoadErr(true); } finally { setLoading(false); setRefreshing(false); }
  }, []);
  useEffect(() => { load(status); }, [status, load]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore || loading) return;
    setLoadingMore(true);
    try { const next = page + 1; const { data } = await adminGetReports(status, next); setReports((p) => [...p, ...(data.reports || [])]); setPage(next); setHasMore(!!data.hasMore); }
    catch (_) {} finally { setLoadingMore(false); }
  }, [loadingMore, hasMore, loading, page, status]);

  // remove the report from the list only when we're viewing pending (it leaves that bucket)
  const afterAction = (id) => { if (status === 'pending') setReports((r) => r.filter((x) => x.id !== id)); else load(status); };

  const act = async (id, fn) => {
    setBusyId(id);
    try { await fn(id); afterAction(id); }
    catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed'); }
    finally { setBusyId(null); }
  };

  const confirmRemove = (item) => {
    const isComment = item.kind === 'comment';
    Alert.alert(isComment ? 'Remove comment' : 'Remove dream', isComment ? 'Delete this comment?' : 'Unpublish this dream?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => act(item.id, isComment ? adminRemoveReportedComment : adminRemoveReportedDream) },
    ]);
  };

  const confirmRemoveBan = (item) => {
    const hasContent = item.kind === 'comment' || item.kind === 'dream';
    Alert.alert(
      hasContent ? 'Remove & ban author' : 'Ban user',
      hasContent
        ? `Take down this ${item.kind} and ban @${item.reported_username || 'user'}?`
        : `Ban @${item.reported_username || 'user'}? There is no post to take down.`,
      [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Temp ban 7d', onPress: () => act(item.id, (id) => adminRemoveAndBan(id, 'temp')) },
      { text: 'Permanent ban', style: 'destructive', onPress: () => act(item.id, (id) => adminRemoveAndBan(id, 'perm')) },
    ]);
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={s.filterRow}>
        {FILTERS.map(([k, label]) => (
          <TouchableOpacity key={k} style={[s.filter, status === k && s.filterActive]} onPress={() => setStatus(k)} activeOpacity={0.8}>
            <Text style={[s.filterTxt, status === k && s.filterTxtActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? <View style={s.center}><ActivityIndicator color="#a855f7" /></View> : (
        <FlatList
          data={reports}
          keyExtractor={(r) => r.id}
          contentContainerStyle={{ padding: 16, paddingTop: 4 }}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(status); }} tintColor="#a855f7" />}
          ListFooterComponent={loadingMore ? <ActivityIndicator color="#a855f7" style={{ marginVertical: 16 }} /> : null}
          ListEmptyComponent={
            loadErr ? <ErrorRetry onRetry={() => load(status)} message="Couldn't load reports — check your connection." /> : (
              <View style={s.empty}>
                <Ionicons name="shield-checkmark" size={40} color={colors.success} />
                <Text style={s.emptyTxt}>{status === 'pending' ? 'No pending reports. All clear.' : `No ${status} reports.`}</Text>
              </View>
            )
          }
          renderItem={({ item }) => (
            <View style={s.card}>
              <View style={s.head}>
                <View style={[s.kindPill, KIND_STYLE[item.kind] || s.kindDream]}>
                  <Ionicons name={KIND_ICON[item.kind] || 'cloud'} size={11} color="#fff" />
                  <Text style={s.kindTxt}>{KIND_LABEL[item.kind] || 'Dream'}</Text>
                </View>
                <View style={s.reasonPill}><Text style={s.reasonTxt}>{item.reason || 'reported'}</Text></View>
                {item.status !== 'pending' && <Text style={s.statusTag}>· {item.status}</Text>}
              </View>

              <View style={s.contentRow}>
                {item.kind !== 'comment' && item.image_url ? (
                  <Image source={{ uri: item.image_url }} style={s.thumb} />
                ) : null}
                <View style={{ flex: 1 }}>
                  {item.kind === 'comment' ? (
                    item.comment_content ? <Text style={s.snippet} numberOfLines={4}>“{item.comment_content}”</Text> : <Text style={s.snippetDim}>Comment deleted.</Text>
                  ) : item.kind === 'dream' ? (
                    <>
                      <Text style={s.dreamTitle} numberOfLines={1}>{item.dream_title || 'Untitled dream'}</Text>
                      {item.transcript ? <Text style={s.snippet} numberOfLines={3}>{item.transcript}</Text> : <Text style={s.snippetDim}>Dream unavailable.</Text>}
                    </>
                  ) : item.evidence ? (
                    <>
                      <Text style={s.dreamTitle} numberOfLines={1}>Reported conversation</Text>
                      {/* Snapshot taken when it was reported — the messages themselves
                          may since have been deleted by the sender. */}
                      <Text style={s.evidence} numberOfLines={10}>{item.evidence}</Text>
                    </>
                  ) : (
                    <Text style={s.snippetDim}>No content attached — a report about the account itself.</Text>
                  )}
                </View>
              </View>

              <Text style={s.meta}>
                By @{item.reported_username || 'unknown'}{item.account_status && item.account_status !== 'active' ? ` (${item.account_status.replace('_', ' ')})` : ''}
                {item.reporter_username ? `  ·  by @${item.reporter_username}` : '  ·  auto-flagged'}
              </Text>

              {item.status === 'pending' && (
                <>
                  <View style={s.actions}>
                    <TouchableOpacity style={[s.btn, s.dismiss]} disabled={busyId === item.id} onPress={() => act(item.id, adminDismissReport)}>
                      <Ionicons name="checkmark" size={15} color={colors.success} /><Text style={[s.btnTxt, { color: colors.success }]}>Dismiss</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[s.btn, s.remove]} disabled={busyId === item.id || (!item.dream_id && !item.comment_id)} onPress={() => confirmRemove(item)}>
                      {busyId === item.id ? <ActivityIndicator size="small" color="#f87171" /> : (<><Ionicons name="trash" size={15} color="#f87171" /><Text style={[s.btnTxt, { color: '#f87171' }]}>Remove</Text></>)}
                    </TouchableOpacity>
                  </View>
                  <TouchableOpacity style={[s.btn, s.removeBan]} disabled={busyId === item.id || !item.reported_user_id} onPress={() => confirmRemoveBan(item)}>
                    <Ionicons name="hand-left" size={15} color="#fb7185" /><Text style={[s.btnTxt, { color: '#fb7185' }]}>Remove + ban author</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          )}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', marginTop: 50, gap: 10 },
  emptyTxt: { color: colors.subtitle, fontSize: 14 },
  filterRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 },
  filter: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  filterActive: { backgroundColor: 'rgba(139,92,246,0.25)', borderColor: colors.borderBright },
  filterTxt: { color: colors.subtitle, fontWeight: '700', fontSize: 11 },
  filterTxtActive: { color: '#fff' },
  card: { backgroundColor: colors.card, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: colors.border, marginBottom: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  kindPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 8 },
  kindDream: { backgroundColor: 'rgba(139,92,246,0.35)' },
  kindComment: { backgroundColor: 'rgba(34,211,238,0.3)' },
  kindMessage: { backgroundColor: 'rgba(245,158,11,0.35)' },
  kindUser: { backgroundColor: 'rgba(248,113,113,0.3)' },
  kindTxt: { color: '#fff', fontSize: 10, fontWeight: '800' },
  reasonPill: { backgroundColor: 'rgba(248,113,113,0.2)', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 8 },
  reasonTxt: { color: '#fca5a5', fontSize: 11, fontWeight: '800', textTransform: 'capitalize' },
  statusTag: { color: colors.subtitle, fontSize: 11, textTransform: 'capitalize' },
  contentRow: { flexDirection: 'row', gap: 12 },
  thumb: { width: 64, height: 64, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.05)' },
  dreamTitle: { color: '#fff', fontSize: 15, fontWeight: '800' },
  snippet: { color: colors.textDim, fontSize: 13, lineHeight: 19, marginTop: 4 },
  snippetDim: { color: colors.muted, fontSize: 12, fontStyle: 'italic', marginTop: 4 },
  // Verbatim transcript — monospaced so the timestamps and names line up.
  evidence: {
    color: colors.text, fontSize: 11.5, lineHeight: 17, marginTop: 6,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    backgroundColor: 'rgba(0,0,0,0.28)', borderRadius: 8, padding: 10,
  },
  meta: { color: colors.subtitle, fontSize: 11, marginTop: 8 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  btn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 12, borderWidth: 1 },
  dismiss: { borderColor: 'rgba(52,211,153,0.4)', backgroundColor: 'rgba(52,211,153,0.08)' },
  remove: { borderColor: 'rgba(248,113,113,0.4)', backgroundColor: 'rgba(248,113,113,0.08)' },
  removeBan: { borderColor: 'rgba(251,113,133,0.5)', backgroundColor: 'rgba(251,113,133,0.1)', marginTop: 10 },
  btnTxt: { fontWeight: '700', fontSize: 13 },
});

const KIND_STYLE = {
  comment: s.kindComment,
  dream: s.kindDream,
  message: s.kindMessage,
  user: s.kindUser,
};
