import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Stars from './Stars';
import { colors, fontSize, spacing, borderRadius } from '../utils/theme';

export default function LoginGate({ icon, title, description, onLogin }) {
  return (
    <View style={s.container}>
      <Stars />
      <View style={s.inner}>
        <LinearGradient
          colors={['rgba(139,92,246,0.2)', 'rgba(236,72,153,0.1)']}
          style={s.iconBox}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        >
          <Ionicons name={icon} size={40} color={colors.accent} />
        </LinearGradient>

        <Text style={s.title}>{title}</Text>
        <Text style={s.desc}>{description}</Text>

        <TouchableOpacity style={s.loginBtn} activeOpacity={0.85} onPress={onLogin}>
          <LinearGradient
            colors={['#7c3aed', '#ec4899']}
            style={s.loginGrad}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
          >
            <Ionicons name="log-in-outline" size={18} color="#fff" />
            <Text style={s.loginText}>Login</Text>
          </LinearGradient>
        </TouchableOpacity>

        <TouchableOpacity style={s.registerBtn} activeOpacity={0.8} onPress={onLogin}>
          <Text style={s.registerText}>
            New here? <Text style={s.registerHighlight}>Create account</Text>
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  inner: { alignItems: 'center', paddingHorizontal: spacing.xl, gap: 14 },
  iconBox: {
    width: 90, height: 90, borderRadius: 28,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(139,92,246,0.35)',
    marginBottom: 8,
  },
  title: { color: colors.text, fontSize: fontSize.xl, fontWeight: '900', textAlign: 'center' },
  desc: { color: colors.subtitle, fontSize: fontSize.sm, textAlign: 'center', lineHeight: 22, maxWidth: 280 },
  loginBtn: { width: 220, borderRadius: borderRadius.lg, overflow: 'hidden', marginTop: 8 },
  loginGrad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14 },
  loginText: { color: '#fff', fontSize: fontSize.md, fontWeight: '800', letterSpacing: 0.5 },
  registerBtn: { marginTop: 4 },
  registerText: { color: colors.subtitle, fontSize: fontSize.sm },
  registerHighlight: { color: colors.accent, fontWeight: '700' },
});
