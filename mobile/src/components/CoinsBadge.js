import React, { useState, useCallback } from 'react';
import { TouchableOpacity, Text, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { getWallet } from '../services/api';
import haptics from '../utils/haptics';

// Server-truth coin balance pill. Refetches on focus (after any spend/purchase),
// never caches the balance as truth. Tap → Coin Store.
export default function CoinsBadge({ style }) {
  const nav = useNavigation();
  const [coins, setCoins] = useState(null);

  useFocusEffect(useCallback(() => {
    let alive = true;
    getWallet().then((r) => { if (alive) setCoins(r.data.balance); }).catch(() => {});
    return () => { alive = false; };
  }, []));

  return (
    <TouchableOpacity style={[s.pill, style]} onPress={() => { haptics.light(); nav.navigate('CoinStore'); }} activeOpacity={0.85}>
      <MaterialCommunityIcons name="circle-multiple-outline" size={15} color="#fbbf24" />
      <Text style={s.txt}>{coins == null ? '—' : coins.toLocaleString()}</Text>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, height: 34, borderRadius: 17, backgroundColor: 'rgba(245,158,11,0.2)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.5)' },
  txt: { color: '#fde68a', fontSize: 13.5, fontWeight: '900' },
});
