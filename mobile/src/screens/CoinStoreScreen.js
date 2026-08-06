import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, Platform, StatusBar, Linking, AppState } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getWallet, getCoinPacks, createRazorpayOrder, verifyRazorpayPayment, createCheckoutHandoff } from '../services/api';
import { openRazorpayCheckout } from '../services/razorpayCheckout';
import { colors, fonts } from '../utils/theme';
import Stars from '../components/Stars';
import Rise from '../components/Rise';
import haptics from '../utils/haptics';

const TOP = (Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 52) + 6;
// price_cents is the smallest currency unit (paise for INR, cents for USD). ₹79 = 7900.
const SYMBOL = { INR: '₹', USD: '$', EUR: '€', GBP: '£' };
const money = (cents, cur) => {
  const sym = SYMBOL[cur] || `${cur} `;
  const major = cents / 100;
  return `${sym}${Number.isInteger(major) ? major.toLocaleString('en-IN') : major.toFixed(2)}`;
};
// Unit price so packs are easy to compare (e.g. "₹1.63/coin").
const perCoin = (cents, coins, cur) => {
  const sym = SYMBOL[cur] || `${cur} `;
  if (!coins) return '';
  return `${sym}${(cents / 100 / coins).toFixed(2)}/coin`;
};

export default function CoinStoreScreen({ navigation }) {
  const [packs, setPacks] = useState([]);
  const [balance, setBalance] = useState(null);
  const [loading, setLoading] = useState(true);
  const [buying, setBuying] = useState(null);

  const load = useCallback(async () => {
    try {
      const [w, p] = await Promise.all([getWallet(), getCoinPacks()]);
      setBalance(w.data.balance);
      setPacks(p.data.packs || []);
    } catch (_) {} finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  // Coming back from the browser after paying on the web — refresh the balance so
  // the newly-purchased coins show up without the user having to reopen the screen.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') load(); });
    return () => sub.remove();
  }, [load]);

  // Buying coins is WEB ONLY. The Android app can't sell coins in-app (Play
  // policy), so a tap hands the purchase off to Razorpay on the website: we mint
  // a one-time link that opens the coin store already signed in, with this pack
  // pre-selected, and open it in the device browser. Balance syncs on return.
  const buy = async (pack) => {
    if (Platform.OS !== 'web') {
      setBuying(pack.id);
      try {
        const { data } = await createCheckoutHandoff(pack.id);
        if (data?.url) {
          haptics.medium();
          await Linking.openURL(data.url);
        } else {
          Alert.alert('Top up on the website', 'Open hallune.pravshi.com in your browser to buy coins.');
        }
      } catch (e) {
        haptics.error();
        Alert.alert('Could not open checkout', e?.response?.data?.error || 'Please try again, or buy coins on the Hallune website.');
      } finally { setBuying(null); }
      return;
    }
    haptics.medium();
    setBuying(pack.id);
    try {
      const { data: order } = await createRazorpayOrder(pack.id);            // server-priced order
      const me = JSON.parse((await AsyncStorage.getItem('user')) || '{}');
      const result = await openRazorpayCheckout({                            // opens the payment modal
        keyId: order.keyId, orderId: order.orderId, amount: order.amount, currency: order.currency,
        description: `${pack.coin_amount.toLocaleString()} coins`,
        prefill: { email: me.email, name: me.full_name || me.username },
      });
      const { data } = await verifyRazorpayPayment(result);                  // server verifies + credits
      setBalance(data.balance);
      haptics.success();
      Alert.alert('Coins added', `+${pack.coin_amount.toLocaleString()} coins. New balance: ${data.balance.toLocaleString()}.`);
    } catch (e) {
      const code = e?.code || '';
      if (code === 'E_USER_CANCELLED' || /cancel/i.test(e?.message || '')) { setBuying(null); return; } // user backed out
      haptics.error();
      const msg = e.response?.status === 503
        ? 'Coin purchases are not available right now.'
        : (e.response?.data?.error || e.message || 'Purchase failed. Please try again.');
      Alert.alert('Purchase failed', msg);
    } finally { setBuying(null); }
  };

  const isWeb = Platform.OS === 'web';

  return (
    <View style={s.container}>
      <Stars />
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.back}><Ionicons name="arrow-back" size={23} color={colors.text} /></TouchableOpacity>
        <Text style={s.title}>Coin Store</Text>
        <View style={{ width: 36 }} />
      </View>

      {/* Balance banner */}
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
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }}>
          {!isWeb && (
            <View style={s.webNotice}>
              <Ionicons name="globe-outline" size={16} color="#c4b5fd" />
              <Text style={s.webNoticeTxt}>Tap a pack to pay securely on the Hallune website. Your balance syncs back here automatically.</Text>
            </View>
          )}
          <Text style={s.sectionLabel}>{isWeb ? 'CHOOSE A PACK' : 'COIN PACKS'}</Text>
          <View style={s.packGrid}>
            {packs.map((pack, i) => (
              <TouchableOpacity
                key={pack.id}
                style={[s.pack, i === 1 && s.packBest]}
                onPress={() => buy(pack)}
                disabled={buying === pack.id}
                activeOpacity={0.85}
              >
                {pack.badge ? <View style={s.badgeWrap}><View style={s.badge}><Text style={s.badgeTxt}>{pack.badge}</Text></View></View> : null}
                <View style={s.coinBadge}><MaterialCommunityIcons name="circle-multiple-outline" size={22} color="#fbbf24" /></View>
                <Text style={s.packCoins}>{pack.coin_amount.toLocaleString()}</Text>
                <Text style={s.packCoinsLbl}>coins</Text>
                <Text style={s.perCoin}>{perCoin(pack.price_cents, pack.coin_amount, pack.currency)}</Text>
                {isWeb ? (
                  <View style={s.buyBtn}>
                    {buying === pack.id
                      ? <ActivityIndicator size="small" color="#fff" />
                      : <Text style={s.buyTxt}>{money(pack.price_cents, pack.currency)}</Text>}
                  </View>
                ) : (
                  <View style={s.priceTag}>
                    {buying === pack.id
                      ? <ActivityIndicator size="small" color={colors.text} />
                      : <Text style={s.priceTagTxt}>{money(pack.price_cents, pack.currency)}</Text>}
                  </View>
                )}
              </TouchableOpacity>
            ))}
          </View>
          <Text style={s.note}>{isWeb
            ? 'Secure payment via Razorpay. Coins are credited by our server only after the payment is cryptographically verified.'
            : 'Tapping a pack opens the Hallune website to pay securely via Razorpay. Coins are credited by our server after the payment is verified, and your balance updates here automatically.'}</Text>
        </ScrollView>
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
  sectionLabel: { color: colors.subtitle, fontSize: 11, fontWeight: '800', letterSpacing: 1, marginBottom: 12 },
  packGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  pack: { width: '48.5%', alignItems: 'center', backgroundColor: colors.card, borderRadius: 16, paddingVertical: 18, paddingHorizontal: 12, marginBottom: 12, borderWidth: 1, borderColor: colors.border, position: 'relative' },
  packBest: { borderColor: 'rgba(245,158,11,0.6)', backgroundColor: 'rgba(245,158,11,0.08)' },
  badgeWrap: { position: 'absolute', top: -8, left: 0, right: 0, alignItems: 'center', zIndex: 2 },
  badge: { backgroundColor: '#7c3aed', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 10 },
  badgeTxt: { color: '#fff', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  coinBadge: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(251,191,36,0.15)', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  packCoins: { color: colors.text, fontFamily: fonts.display, fontSize: 25 },
  packCoinsLbl: { color: colors.subtitle, fontSize: 12, marginTop: 1 },
  perCoin: { color: colors.muted, fontSize: 11, fontWeight: '700', marginTop: 4, marginBottom: 12 },
  buyBtn: { backgroundColor: '#7c3aed', borderRadius: 12, paddingHorizontal: 18, paddingVertical: 10, minWidth: 90, alignItems: 'center' },
  buyTxt: { color: '#fff', fontSize: 15, fontWeight: '800' },
  priceTag: { borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10, minWidth: 90, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: colors.border },
  priceTagTxt: { color: colors.text, fontSize: 15, fontWeight: '800' },
  webNotice: { flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: 'rgba(139,92,246,0.12)', borderWidth: 1, borderColor: 'rgba(139,92,246,0.3)', borderRadius: 14, padding: 12, marginBottom: 16 },
  webNoticeTxt: { flex: 1, color: '#d4cde6', fontSize: 12.5, lineHeight: 18, fontWeight: '600' },
  note: { color: colors.muted, fontSize: 11.5, lineHeight: 17, marginTop: 14, fontStyle: 'italic' },
});
