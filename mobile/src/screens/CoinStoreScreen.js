import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Platform, StatusBar, AppState } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { getWallet } from '../services/api';
import { colors, fonts } from '../utils/theme';
import Stars from '../components/Stars';
import Rise from '../components/Rise';

const TOP = (Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 52) + 6;

// Reader-app model (Play compliant): the Android app sells NOTHING in-app — no
// packs, prices, purchase flow, or payment links. It only shows the balance and
// what coins do. Buying happens entirely on the website, outside the app.
export default function CoinStoreScreen({ navigation }) {
  const [balance, setBalance] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try { const w = await getWallet(); setBalance(w.data.balance); }
    catch (_) {} finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  // Refresh the balance when the app returns to the foreground (e.g. after the
  // user has topped up on the web) so it stays current.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') load(); });
    return () => sub.remove();
  }, [load]);

  return (
    <View style={s.container}>
      <Stars />
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.back}><Ionicons name="arrow-back" size={23} color={colors.text} /></TouchableOpacity>
        <Text style={s.title}>Coins</Text>
        <View style={{ width: 36 }} />
      </View>

      {/* Balance */}
      <Rise>
        <LinearGradient colors={['#f59e0b', '#b45309']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.balanceCard}>
          <MaterialCommunityIcons name="circle-multiple-outline" size={25} color="#fff" />
          <View style={{ marginLeft: 10 }}>
            <Text style={s.balLbl}>YOUR BALANCE</Text>
            <Text style={s.balVal}>{balance == null ? '—' : balance.toLocaleString()} coins</Text>
          </View>
          <TouchableOpacity style={s.histBtn} onPress={() => navigation.navigate('TransactionHistory')} activeOpacity={0.8}>
            <Ionicons name="receipt-outline" size={18} color="#fff" />
          </TouchableOpacity>
        </LinearGradient>
      </Rise>

      {loading ? (
        <ActivityIndicator color="#f59e0b" style={{ marginTop: 50 }} />
      ) : (
        <View style={s.infoWrap}>
          <View style={s.infoCard}>
            <View style={s.infoIcon}><MaterialCommunityIcons name="circle-multiple-outline" size={26} color="#fbbf24" /></View>
            <Text style={s.infoTitle}>What coins do</Text>
            <Text style={s.infoBody}>
              Coins power your AI dream visuals — each image you create uses a few, and you get a free allowance every day.
            </Text>
            <Text style={s.infoNote}>
              Coins are managed through your Hallune account on the web. Your balance here updates automatically.
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingTop: TOP, paddingHorizontal: 14, paddingBottom: 8 },
  back: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: colors.text, fontSize: 17, fontWeight: '800', textAlign: 'center' },
  balanceCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 6, padding: 16, borderRadius: 18 },
  balLbl: { color: 'rgba(255,255,255,0.8)', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  balVal: { color: '#fff', fontFamily: fonts.display, fontSize: 25, marginTop: 2 },
  histBtn: { marginLeft: 'auto', width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.2)', alignItems: 'center', justifyContent: 'center' },
  infoWrap: { padding: 16 },
  infoCard: { backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 22, alignItems: 'center' },
  infoIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(251,191,36,0.15)', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  infoTitle: { color: colors.text, fontFamily: fonts.display, fontSize: 19, marginBottom: 8 },
  infoBody: { color: colors.textDim, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  infoNote: { color: colors.muted, fontSize: 12.5, lineHeight: 18, textAlign: 'center', marginTop: 14 },
});
