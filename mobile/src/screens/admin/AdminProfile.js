import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, Alert, Image } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { adminMe, adminUpdateProfile, adminChangePassword, admin2faSetup, admin2faEnable, admin2faDisable } from '../../services/api';
import { colors } from '../../utils/theme';
import ErrorRetry from '../../components/ErrorRetry';

const fmtDate = (d) => { try { return d ? new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—'; } catch { return '—'; } };

// `tint` lets the admin console (violet) and management console (cyan) each keep
// their accent while sharing this screen.
export default function AdminProfile({ tint = '#a855f7' }) {
  const grad = [tint, '#ec4899'];
  const [admin, setAdmin] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  // Two-factor (TOTP)
  const [twoFaOn, setTwoFaOn] = useState(false);
  const [qr, setQr] = useState(null);          // data-URL QR while setting up
  const [secret, setSecret] = useState('');    // manual-entry fallback
  const [tfaCode, setTfaCode] = useState('');  // code typed during enable/disable
  const [tfaBusy, setTfaBusy] = useState(false);

  const loadMe = async () => {
    setError(false); setLoading(true);
    try {
      const { data } = await adminMe();
      setAdmin(data.admin);
      setFullName(data.admin.full_name || '');
      setUsername(data.admin.username || '');
      setEmail(data.admin.email || '');
      setTwoFaOn(!!data.admin.totp_enabled);
    } catch (_) { setError(true); } finally { setLoading(false); }
  };
  useEffect(() => { loadMe(); }, []);

  const startSetup = async () => {
    setTfaBusy(true);
    try {
      const { data } = await admin2faSetup();
      setQr(data.qr); setSecret(data.secret); setTfaCode('');
    } catch (e) { Alert.alert('Error', e.response?.data?.error || 'Could not start setup'); }
    finally { setTfaBusy(false); }
  };

  const enable2fa = async () => {
    if (tfaCode.trim().length !== 6) { Alert.alert('Enter the 6-digit code', 'Open your authenticator app and type the current code.'); return; }
    setTfaBusy(true);
    try {
      await admin2faEnable(tfaCode.trim());
      setTwoFaOn(true); setQr(null); setSecret(''); setTfaCode('');
      Alert.alert('Two-factor enabled', 'You will be asked for a code at every login.');
    } catch (e) { Alert.alert('Error', e.response?.data?.error || 'Invalid code'); }
    finally { setTfaBusy(false); }
  };

  const disable2fa = async () => {
    if (tfaCode.trim().length !== 6) { Alert.alert('Enter the 6-digit code', 'Confirm with a current code to turn 2FA off.'); return; }
    setTfaBusy(true);
    try {
      await admin2faDisable(tfaCode.trim());
      setTwoFaOn(false); setTfaCode('');
      Alert.alert('Two-factor disabled', 'Your account no longer requires a code.');
    } catch (e) { Alert.alert('Error', e.response?.data?.error || 'Invalid code'); }
    finally { setTfaBusy(false); }
  };

  const saveProfile = async () => {
    setSavingProfile(true);
    try {
      const { data } = await adminUpdateProfile({ fullName, username: username.toLowerCase(), email });
      setAdmin((a) => ({ ...a, ...data.admin }));
      Alert.alert('Saved', 'Your profile has been updated.');
    } catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed to update'); }
    finally { setSavingProfile(false); }
  };

  const savePassword = async () => {
    if (newPass.length < 8) { Alert.alert('Error', 'New password must be at least 8 characters'); return; }
    if (newPass !== confirmPass) { Alert.alert('Error', 'New passwords do not match'); return; }
    setSavingPass(true);
    try {
      await adminChangePassword(curPass, newPass);
      setCurPass(''); setNewPass(''); setConfirmPass('');
      Alert.alert('Done', 'Your password has been changed.');
    } catch (e) { Alert.alert('Error', e.response?.data?.error || 'Failed to change password'); }
    finally { setSavingPass(false); }
  };

  if (loading) return <View style={s.center}><ActivityIndicator color={tint} /></View>;
  if (error && !admin) return <ErrorRetry onRetry={loadMe} message="Couldn't load your profile." />;

  const initial = (admin?.username || '?')[0].toUpperCase();

  return (
    <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
      {/* Hero */}
      <View style={s.hero}>
        <LinearGradient colors={[`${tint}33`, 'transparent']} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} />
        <View style={[s.avatarGlow, { shadowColor: tint }]}>
          <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.avatarRing}>
            <View style={s.avatarInner}><Text style={s.avatarTxt}>{initial}</Text></View>
          </LinearGradient>
        </View>
        <Text style={s.name}>@{admin?.username}</Text>
        {admin?.full_name ? <Text style={s.fullName}>{admin.full_name}</Text> : null}
        <View style={[s.rolePill, { backgroundColor: `${tint}22`, borderColor: `${tint}55` }]}>
          <Ionicons name="shield-checkmark" size={12} color={tint} />
          <Text style={[s.roleTxt, { color: tint }]}>{admin?.role}</Text>
        </View>

        <View style={s.chipsRow}>
          <View style={s.chip}>
            <View style={[s.dot, { backgroundColor: admin?.is_active === false ? '#f87171' : '#34d399' }]} />
            <Text style={s.chipTxt}>{admin?.is_active === false ? 'Disabled' : 'Active'}</Text>
          </View>
          <View style={s.chip}><Ionicons name="mail-outline" size={12} color={colors.subtitle} /><Text style={s.chipTxt} numberOfLines={1}>{admin?.email}</Text></View>
        </View>
        <View style={s.chipsRow}>
          <View style={s.chip}><Ionicons name="calendar-outline" size={12} color={colors.subtitle} /><Text style={s.chipTxt}>Joined {fmtDate(admin?.created_at)}</Text></View>
          <View style={s.chip}><Ionicons name="time-outline" size={12} color={colors.subtitle} /><Text style={s.chipTxt}>Seen {fmtDate(admin?.last_login_at)}</Text></View>
        </View>
      </View>

      {/* Account details */}
      <View style={s.card}>
        <View style={s.cardHead}><Ionicons name="person-circle-outline" size={18} color={tint} /><Text style={s.cardTitle}>Account details</Text></View>
        <Field icon="text-outline" label="FULL NAME" value={fullName} onChangeText={setFullName} placeholder="Full name" tint={tint} />
        <Field icon="at-outline" label="USERNAME" value={username} onChangeText={(v) => setUsername(v.toLowerCase().replace(/[^a-z0-9_]/g, ''))} autoCapitalize="none" placeholder="username" tint={tint} />
        <Field icon="mail-outline" label="EMAIL" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="email" tint={tint} />
        <GradBtn label="Save changes" busy={savingProfile} onPress={saveProfile} grad={grad} />
      </View>

      {/* Change password */}
      <View style={s.card}>
        <View style={s.cardHead}><Ionicons name="lock-closed-outline" size={18} color={tint} /><Text style={s.cardTitle}>Change password</Text></View>
        <Field icon="key-outline" label="CURRENT PASSWORD" value={curPass} onChangeText={setCurPass} secureTextEntry placeholder="••••••••" tint={tint} />
        <Field icon="lock-closed-outline" label="NEW PASSWORD" value={newPass} onChangeText={setNewPass} secureTextEntry placeholder="At least 8 characters" tint={tint} />
        <Field icon="checkmark-done-outline" label="CONFIRM NEW PASSWORD" value={confirmPass} onChangeText={setConfirmPass} secureTextEntry placeholder="Repeat new password" tint={tint} />
        <GradBtn label="Update password" busy={savingPass} onPress={savePassword} grad={grad} />
      </View>

      {/* Two-factor authentication */}
      <View style={s.card}>
        <View style={s.cardHead}>
          <Ionicons name="shield-checkmark-outline" size={18} color={tint} />
          <Text style={s.cardTitle}>Two-factor authentication</Text>
          <View style={{ flex: 1 }} />
          <View style={[s.statusPill, { backgroundColor: twoFaOn ? '#34d39922' : 'rgba(255,255,255,0.06)', borderColor: twoFaOn ? '#34d39955' : colors.border }]}>
            <View style={[s.dot, { backgroundColor: twoFaOn ? '#34d399' : colors.muted }]} />
            <Text style={[s.statusTxt, { color: twoFaOn ? '#34d399' : colors.subtitle }]}>{twoFaOn ? 'On' : 'Off'}</Text>
          </View>
        </View>

        {twoFaOn ? (
          <>
            <Text style={s.tfaHint}>A login code from your authenticator app is required every time you sign in. Enter a current code to turn this off.</Text>
            <Field icon="keypad-outline" label="CURRENT CODE" value={tfaCode} onChangeText={(v) => setTfaCode(v.replace(/[^0-9]/g, '').slice(0, 6))} keyboardType="number-pad" placeholder="6-digit code" tint={tint} />
            <TouchableOpacity style={s.dangerBtn} onPress={disable2fa} disabled={tfaBusy} activeOpacity={0.85}>
              {tfaBusy ? <ActivityIndicator color="#f87171" /> : <Text style={s.dangerTxt}>Disable two-factor</Text>}
            </TouchableOpacity>
          </>
        ) : qr ? (
          <>
            <Text style={s.tfaHint}>1. Open Google Authenticator (or Authy) and scan this QR — or add the key manually. 2. Enter the 6-digit code it shows to confirm.</Text>
            <View style={s.qrWrap}><Image source={{ uri: qr }} style={s.qrImg} /></View>
            <Text style={s.secretLabel}>Manual key</Text>
            <Text selectable style={s.secret}>{secret}</Text>
            <Field icon="keypad-outline" label="CODE FROM APP" value={tfaCode} onChangeText={(v) => setTfaCode(v.replace(/[^0-9]/g, '').slice(0, 6))} keyboardType="number-pad" placeholder="6-digit code" tint={tint} />
            <GradBtn label="Confirm & enable" busy={tfaBusy} onPress={enable2fa} grad={grad} />
          </>
        ) : (
          <>
            <Text style={s.tfaHint}>Protect this admin account with a second factor. You'll scan a QR with a free authenticator app and enter a code at each login — no SMS or phone number needed.</Text>
            <GradBtn label="Set up two-factor" busy={tfaBusy} onPress={startSetup} grad={grad} />
          </>
        )}
      </View>

      <View style={{ height: 24 }} />
    </ScrollView>
  );
}

const Field = ({ icon, label, tint, ...props }) => (
  <View style={{ marginTop: 14 }}>
    <Text style={s.fieldLabel}>{label}</Text>
    <View style={s.fieldBox}>
      <Ionicons name={icon} size={16} color={colors.subtitle} style={{ marginRight: 10 }} />
      <TextInput style={s.fieldInput} placeholderTextColor={colors.muted} selectionColor={tint} {...props} />
    </View>
  </View>
);

const GradBtn = ({ label, busy, onPress, grad }) => (
  <TouchableOpacity style={s.btn} onPress={onPress} disabled={busy} activeOpacity={0.85}>
    <LinearGradient colors={grad} style={s.btnGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
      {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnTxt}>{label}</Text>}
    </LinearGradient>
  </TouchableOpacity>
);

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingBottom: 30 },
  hero: { alignItems: 'center', paddingTop: 22, paddingBottom: 22, overflow: 'hidden' },
  avatarGlow: { borderRadius: 48, shadowOpacity: 0.7, shadowRadius: 22, shadowOffset: { width: 0, height: 6 }, elevation: 14 },
  avatarRing: { width: 92, height: 92, borderRadius: 46, padding: 3, alignItems: 'center', justifyContent: 'center' },
  avatarInner: { flex: 1, width: '100%', borderRadius: 44, backgroundColor: '#140c28', alignItems: 'center', justifyContent: 'center' },
  avatarTxt: { color: '#fff', fontSize: 38, fontWeight: '900' },
  name: { color: '#fff', fontSize: 24, fontWeight: '900', marginTop: 14 },
  fullName: { color: colors.subtitle, fontSize: 13, marginTop: 2 },
  rolePill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 50, borderWidth: 1, marginTop: 10 },
  roleTxt: { fontSize: 12, fontWeight: '800', textTransform: 'capitalize' },
  chipsRow: { flexDirection: 'row', gap: 8, marginTop: 10, paddingHorizontal: 16, maxWidth: '100%' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: colors.hairline, borderRadius: 50, paddingHorizontal: 11, paddingVertical: 6, maxWidth: 190 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  chipTxt: { color: colors.textDim, fontSize: 11, fontWeight: '600' },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 16, borderWidth: 1, borderColor: colors.border, marginHorizontal: 16, marginTop: 14 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  cardTitle: { color: '#fff', fontSize: 16, fontWeight: '800' },
  fieldLabel: { color: colors.subtitle, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 7 },
  fieldBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingHorizontal: 14, height: 50 },
  fieldInput: { flex: 1, color: '#fff', fontSize: 15 },
  btn: { borderRadius: 50, overflow: 'hidden', marginTop: 20, shadowColor: '#a855f7', shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 8 },
  btnGrad: { alignItems: 'center', paddingVertical: 15 },
  btnTxt: { color: '#fff', fontSize: 15, fontWeight: '800', letterSpacing: 0.3 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 50, borderWidth: 1 },
  statusTxt: { fontSize: 11, fontWeight: '800' },
  tfaHint: { color: colors.textDim, fontSize: 12.5, lineHeight: 18, marginTop: 8 },
  qrWrap: { alignSelf: 'center', backgroundColor: '#fff', padding: 12, borderRadius: 16, marginTop: 16 },
  qrImg: { width: 200, height: 200 },
  secretLabel: { color: colors.subtitle, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginTop: 16 },
  secret: { color: '#fff', fontSize: 14, fontWeight: '700', letterSpacing: 1, marginTop: 5, fontFamily: 'monospace' },
  dangerBtn: { borderRadius: 50, marginTop: 20, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: '#f8717155', backgroundColor: '#f8717111' },
  dangerTxt: { color: '#f87171', fontSize: 15, fontWeight: '800' },
});
