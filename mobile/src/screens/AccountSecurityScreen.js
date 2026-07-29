import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView,
  ActivityIndicator, KeyboardAvoidingView, Platform, StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { getMe, changePassword, requestEmailChange, confirmEmailChange } from '../services/api';
import { colors, fontSize } from '../utils/theme';
import haptics from '../utils/haptics';

const errOf = (e, fallback) => e?.response?.data?.error || fallback;

export default function AccountSecurityScreen({ navigation }) {
  const [me, setMe] = useState(null); // { has_password, email }

  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwErr, setPwErr] = useState(''); const [pwMsg, setPwMsg] = useState('');

  const [stage, setStage] = useState('idle'); // idle | code
  const [newEmail, setNewEmail] = useState('');
  const [emailPw, setEmailPw] = useState('');
  const [otp, setOtp] = useState('');
  const [emBusy, setEmBusy] = useState(false);
  const [emErr, setEmErr] = useState(''); const [emMsg, setEmMsg] = useState('');

  useEffect(() => { getMe().then(({ data }) => setMe(data.user)).catch(() => {}); }, []);
  const hasPw = me ? !!me.has_password : true;

  const doChangePassword = async () => {
    setPwErr(''); setPwMsg('');
    if (newPw.length < 8) { setPwErr('New password must be at least 8 characters.'); return; }
    if (newPw !== confirmPw) { setPwErr('New passwords don’t match.'); return; }
    setPwBusy(true); haptics.light();
    try {
      const { data } = await changePassword(hasPw ? curPw : '', newPw);
      setPwMsg(data.message || 'Password updated.'); setCurPw(''); setNewPw(''); setConfirmPw('');
      setMe((m) => ({ ...m, has_password: true }));
    } catch (e) { setPwErr(errOf(e, 'Could not change password.')); }
    finally { setPwBusy(false); }
  };

  const doRequestEmail = async () => {
    setEmErr(''); setEmMsg('');
    if (!/^\S+@\S+\.\S+$/.test(newEmail.trim())) { setEmErr('Enter a valid email address.'); return; }
    setEmBusy(true); haptics.light();
    try {
      const { data } = await requestEmailChange(newEmail.trim(), hasPw ? emailPw : undefined);
      setStage('code');
      setEmMsg(data.devOtp ? `Dev code: ${data.devOtp}` : 'We sent a 6-digit code to your new email.');
    } catch (e) { setEmErr(errOf(e, 'Could not send the code.')); }
    finally { setEmBusy(false); }
  };

  const doConfirmEmail = async () => {
    setEmErr(''); setEmMsg('');
    if (otp.trim().length !== 6) { setEmErr('Enter the 6-digit code.'); return; }
    setEmBusy(true); haptics.light();
    try {
      const { data } = await confirmEmailChange(newEmail.trim(), otp.trim());
      setEmMsg('Email updated ✓'); setStage('idle'); setOtp(''); setEmailPw('');
      setMe((m) => ({ ...m, email: data.email })); setNewEmail('');
    } catch (e) { setEmErr(errOf(e, 'Could not verify the code.')); }
    finally { setEmBusy(false); }
  };

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <LinearGradient colors={['#15032b', 'transparent']} style={s.header}>
        <View style={s.headerRow}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={s.back} activeOpacity={0.8}>
            <Ionicons name="chevron-back" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Account & Security</Text>
          <View style={{ width: 38 }} />
        </View>
      </LinearGradient>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          {/* Password */}
          <View style={s.card}>
            <View style={s.cardHead}><Ionicons name="lock-closed-outline" size={16} color={colors.text} /><Text style={s.cardTitle}>{hasPw ? 'Change password' : 'Set a password'}</Text></View>
            <Text style={s.cardSub}>{hasPw ? 'Enter your current password and choose a new one.' : 'You signed in with Google — set a password to also log in with email.'}</Text>
            {hasPw ? (<>
              <Text style={s.label}>Current password</Text>
              <TextInput style={s.input} secureTextEntry value={curPw} onChangeText={setCurPw} placeholder="Current password" placeholderTextColor={colors.muted} />
            </>) : null}
            <Text style={s.label}>New password</Text>
            <TextInput style={s.input} secureTextEntry value={newPw} onChangeText={setNewPw} placeholder="At least 8 characters" placeholderTextColor={colors.muted} />
            <Text style={s.label}>Confirm new password</Text>
            <TextInput style={s.input} secureTextEntry value={confirmPw} onChangeText={setConfirmPw} placeholder="Re-enter new password" placeholderTextColor={colors.muted} />
            {pwErr ? <Text style={s.err}>{pwErr}</Text> : null}
            {pwMsg ? <Text style={s.ok}>{pwMsg}</Text> : null}
            <TouchableOpacity style={[s.btn, pwBusy && { opacity: 0.6 }]} onPress={doChangePassword} disabled={pwBusy} activeOpacity={0.85}>
              {pwBusy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnTxt}>{hasPw ? 'Change password' : 'Set password'}</Text>}
            </TouchableOpacity>
          </View>

          {/* Email */}
          <View style={s.card}>
            <View style={s.cardHead}><Ionicons name="mail-outline" size={16} color={colors.text} /><Text style={s.cardTitle}>Change email</Text></View>
            <Text style={s.cardSub}>Current: <Text style={{ color: colors.text, fontWeight: '700' }}>{me?.email || '—'}</Text></Text>
            {stage === 'idle' ? (<>
              <Text style={s.label}>New email</Text>
              <TextInput style={s.input} keyboardType="email-address" autoCapitalize="none" value={newEmail} onChangeText={setNewEmail} placeholder="you@example.com" placeholderTextColor={colors.muted} />
              {hasPw ? (<>
                <Text style={s.label}>Current password</Text>
                <TextInput style={s.input} secureTextEntry value={emailPw} onChangeText={setEmailPw} placeholder="Confirm it’s you" placeholderTextColor={colors.muted} />
              </>) : null}
              {emErr ? <Text style={s.err}>{emErr}</Text> : null}
              {emMsg ? <Text style={s.ok}>{emMsg}</Text> : null}
              <TouchableOpacity style={[s.btn, emBusy && { opacity: 0.6 }]} onPress={doRequestEmail} disabled={emBusy} activeOpacity={0.85}>
                {emBusy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnTxt}>Send verification code</Text>}
              </TouchableOpacity>
            </>) : (<>
              <Text style={s.label}>Enter the 6-digit code sent to {newEmail}</Text>
              <TextInput style={s.input} keyboardType="number-pad" maxLength={6} value={otp} onChangeText={(t) => setOtp(t.replace(/\D/g, ''))} placeholder="123456" placeholderTextColor={colors.muted} />
              {emErr ? <Text style={s.err}>{emErr}</Text> : null}
              {emMsg ? <Text style={s.ok}>{emMsg}</Text> : null}
              <TouchableOpacity style={[s.btn, emBusy && { opacity: 0.6 }]} onPress={doConfirmEmail} disabled={emBusy} activeOpacity={0.85}>
                {emBusy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnTxt}>Verify & update email</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={s.btnGhost} onPress={() => { setStage('idle'); setOtp(''); setEmErr(''); setEmMsg(''); }} activeOpacity={0.8}>
                <Text style={s.btnGhostTxt}>Cancel</Text>
              </TouchableOpacity>
            </>)}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { paddingTop: Platform.OS === 'ios' ? 56 : 42, paddingBottom: 10, paddingHorizontal: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  card: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 16, marginBottom: 16 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  cardTitle: { color: colors.text, fontSize: fontSize.md, fontWeight: '800' },
  cardSub: { color: colors.subtitle, fontSize: 13, marginBottom: 12, lineHeight: 19 },
  label: { color: colors.subtitle, fontSize: 12, fontWeight: '700', marginTop: 12, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.4 },
  input: { backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, color: colors.text, fontSize: 15 },
  err: { color: '#f87171', fontSize: 13, marginTop: 12, fontWeight: '600' },
  ok: { color: '#34d399', fontSize: 13, marginTop: 12, fontWeight: '700' },
  btn: { backgroundColor: '#7c3aed', borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 16 },
  btnTxt: { color: '#fff', fontSize: 15, fontWeight: '800' },
  btnGhost: { paddingVertical: 12, alignItems: 'center', marginTop: 8 },
  btnGhostTxt: { color: colors.subtitle, fontSize: 14, fontWeight: '700' },
});
