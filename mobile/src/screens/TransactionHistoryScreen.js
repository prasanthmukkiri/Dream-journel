import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Platform, StatusBar } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getCoinTransactions } from '../services/api';
import { colors } from '../utils/theme';
import Stars from '../components/Stars';

const TOP = (Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 52) + 6;

const META = {
  purchase:          { icon: 'card',            color: '#22c55e', label: 'Purchase' },
  spend_generation:  { icon: 'sparkles',        color: '#a855f7', label: 'AI generation' },
  spend_contest:     { icon: 'trophy',          color: '#f59e0b', label: 'Contest entry' },
  refund:            { icon: 'arrow-undo',      color: '#22d3ee', label: 'Refund' },
  admin_adjustment:  { icon: 'shield-checkmark',color: '#60a5fa', label: 'Adjustment' },
  signup_bonus:      { icon: 'gift',            color: '#ec4899', label: 'Bonus' },
};
const when = (d) => new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function TransactionHistoryScreen({ navigation }) {
  const [txs, setTxs] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try { const { data } = await getCoinTransactions(0); setTxs(data.transactions || []); }
    catch (_) {} finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <View style={s.container}>
      <Stars />
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.back}><Ionicons name="arrow-back" size={23} color={colors.text} /></TouchableOpacity>
        <Text style={s.title}>Transaction History</Text>
        <View style={{ width: 36 }} />
      </View>

      {loading ? (
        <ActivityIndicator color="#a855f7" style={{ marginTop: 50 }} />
      ) : (
        <FlatList
          data={txs}
          keyExtractor={(t) => t.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 40, flexGrow: 1 }}
          renderItem={({ item }) => {
            const m = META[item.type] || { icon: 'ellipse', color: colors.muted, label: item.type };
            const credit = item.amount > 0;
            return (
              <View style={s.row}>
                <View style={[s.icon, { backgroundColor: m.color + '22' }]}><Ionicons name={m.icon} size={18} color={m.color} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.label}>{m.label}</Text>
                  <Text style={s.date}>{when(item.created_at)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[s.amt, { color: credit ? '#22c55e' : '#f87171' }]}>{credit ? '+' : ''}{item.amount}</Text>
                  <Text style={s.bal}>bal {item.balance_after}</Text>
                </View>
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={s.empty}>
              <View style={s.emptyIcon}><Ionicons name="receipt-outline" size={40} color="#8b5cf6" /></View>
              <Text style={s.emptyTxt}>No transactions yet</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingTop: TOP, paddingHorizontal: 14, paddingBottom: 8 },
  back: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: colors.text, fontSize: 17, fontWeight: '800', textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: 14, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: colors.border },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.text, fontSize: 14.5, fontWeight: '700' },
  date: { color: colors.subtitle, fontSize: 12, marginTop: 2 },
  amt: { fontSize: 16, fontWeight: '900' },
  bal: { color: colors.muted, fontSize: 11, marginTop: 2 },
  empty: { alignItems: 'center', paddingTop: 80 },
  emptyIcon: { width: 78, height: 78, borderRadius: 39, backgroundColor: 'rgba(139,92,246,0.12)', alignItems: 'center', justifyContent: 'center', marginBottom: 16, borderWidth: 1, borderColor: 'rgba(139,92,246,0.25)' },
  emptyTxt: { color: colors.subtitle, fontSize: 14 },
});
