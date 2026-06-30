import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../utils/theme';

// Shown when a data load fails, instead of a blank/stale screen.
export default function ErrorRetry({ onRetry, message = "Couldn't load — check your connection." }) {
  return (
    <View style={s.wrap}>
      <Ionicons name="cloud-offline-outline" size={40} color={colors.muted} />
      <Text style={s.msg}>{message}</Text>
      {onRetry ? (
        <TouchableOpacity style={s.btn} onPress={onRetry} activeOpacity={0.85}>
          <Ionicons name="refresh" size={16} color="#fff" />
          <Text style={s.btnTxt}>Retry</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30, gap: 12, minHeight: 240 },
  msg: { color: colors.subtitle, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(139,92,246,0.3)', borderWidth: 1, borderColor: colors.border, borderRadius: 50, paddingHorizontal: 22, paddingVertical: 11 },
  btnTxt: { color: '#fff', fontWeight: '800', fontSize: 14 },
});
