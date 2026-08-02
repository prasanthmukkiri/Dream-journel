import React, { useState } from 'react';
import {
  View, Text, TextInput, StyleSheet, TouchableOpacity,
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StatusBar,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Stars from '../components/Stars';
import { forgotPassword, resetPassword } from '../services/api';
import { colors } from '../utils/theme';

const Field = ({ icon, error, ...props }) => (
  <View style={{ marginBottom: 16 }}>
    <View style={[f.box, error && f.boxErr]}>
      <Ionicons name={icon} size={16} color={colors.subtitle} style={{ marginRight: 10 }} />
      <TextInput style={f.input} placeholderTextColor="rgba(255,255,255,0.25)" selectionColor="#8b5cf6" {...props} />
    </View>
    {error ? <Text style={f.err}>{error}</Text> : null}
  </View>
);

export default function ForgotPasswordScreen({ navigation }) {
  const [phase, setPhase] = useState(1); // 1 = request code, 2 = reset
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const sendCode = async () => {
    if (!/\S+@\S+\.\S+/.test(email)) { setError('Enter a valid email'); return; }
    setError(''); setLoading(true);
    try {
      const { data } = await forgotPassword(email.trim().toLowerCase());
      setNotice(data.devOtp ? `Dev code: ${data.devOtp}` : 'A reset code has been sent to your email.');
      setPhase(2);
    } catch (e) { setError(e.response?.data?.error || 'Something went wrong'); }
    finally { setLoading(false); }
  };

  const doReset = async () => {
    if (otp.length !== 6) { setError('Enter the 6-digit code'); return; }
    if (newPass.length < 8) { setError('Password must be at least 8 characters'); return; }
    if (newPass !== confirmPass) { setError('Passwords do not match'); return; }
    setError(''); setLoading(true);
    try {
      await resetPassword(email.trim().toLowerCase(), otp, newPass);
      navigation.replace('Login');
    } catch (e) { setError(e.response?.data?.error || 'Could not reset password'); }
    finally { setLoading(false); }
  };

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <Stars />
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <TouchableOpacity style={s.back} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={24} color="#fff" />
        </TouchableOpacity>

        <Text style={s.title}>Reset password</Text>
        <Text style={s.sub}>
          {phase === 1 ? 'Enter your email and we’ll send a reset code.' : 'Enter the code and your new password.'}
        </Text>

        <View style={s.card}>
          {phase === 1 ? (
            <>
              <Field icon="mail-outline" value={email} onChangeText={(v) => { setEmail(v); setError(''); }}
                keyboardType="email-address" autoCapitalize="none" placeholder="you@email.com" error={error} />
              <TouchableOpacity style={s.btn} activeOpacity={0.85} disabled={loading} onPress={sendCode}>
                <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.btnGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                  {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnTxt}>Send reset code</Text>}
                </LinearGradient>
              </TouchableOpacity>
            </>
          ) : (
            <>
              {notice ? <Text style={s.notice}>{notice}</Text> : null}
              <Field icon="keypad-outline" value={otp} onChangeText={(v) => { setOtp(v.replace(/\D/g, '').slice(0, 6)); setError(''); }}
                keyboardType="number-pad" placeholder="6-digit code" />
              <Field icon="lock-closed-outline" value={newPass} onChangeText={(v) => { setNewPass(v); setError(''); }}
                secureTextEntry placeholder="New password (min 8 chars)" />
              <Field icon="lock-closed-outline" value={confirmPass} onChangeText={(v) => { setConfirmPass(v); setError(''); }}
                secureTextEntry placeholder="Confirm password" error={error} />
              <TouchableOpacity style={s.btn} activeOpacity={0.85} disabled={loading} onPress={doReset}>
                <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.btnGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                  {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnTxt}>Reset password</Text>}
                </LinearGradient>
              </TouchableOpacity>
              <TouchableOpacity onPress={sendCode} style={{ marginTop: 14, alignItems: 'center' }}>
                <Text style={s.resend}>Resend code</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const f = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: 14, paddingHorizontal: 14, height: 52 },
  boxErr: { borderColor: '#f87171' },
  input: { flex: 1, color: '#fff', fontSize: 15 },
  err: { color: '#f87171', fontSize: 11, marginTop: 5 },
});

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 60 },
  back: { position: 'absolute', top: 50, left: 16, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontSize: 28, fontWeight: '900', marginBottom: 8 },
  sub: { color: colors.subtitle, fontSize: 14, lineHeight: 20, marginBottom: 24 },
  card: { backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 24, padding: 22, borderWidth: 1, borderColor: 'rgba(139,92,246,0.2)' },
  btn: { borderRadius: 50, overflow: 'hidden', marginTop: 4, shadowColor: '#a855f7', shadowOpacity: 0.5, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  btnGrad: { alignItems: 'center', justifyContent: 'center', paddingVertical: 15 },
  btnTxt: { color: '#fff', fontSize: 16, fontWeight: '800' },
  notice: { color: '#22d3ee', fontSize: 13, marginBottom: 14, textAlign: 'center' },
  resend: { color: colors.accent, fontSize: 13, fontWeight: '600' },
});
