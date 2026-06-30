import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, StyleSheet, TouchableOpacity,
  ActivityIndicator, KeyboardAvoidingView, Platform,
  ScrollView, StatusBar, Image,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { GoogleSignin, statusCodes, isGoogleAvailable } from '../services/googleAuth';
import Stars from '../components/Stars';
import { loginEmail, loginGoogle } from '../services/api';
import { setToken } from '../utils/tokenStore';
import { colors, spacing, fontSize, borderRadius } from '../utils/theme';

// Configure once when module loads
GoogleSignin.configure({
  webClientId: '787160850952-k8uqsojh37pf6n0cjcu3skorf7b7t1lj.apps.googleusercontent.com',
  offlineAccess: false,
});

const Field = ({ label, icon, right, error, ...props }) => (
  <View style={f.wrap}>
    {label ? <Text style={f.label}>{label}</Text> : null}
    <View style={[f.box, error && f.boxErr]}>
      {icon ? <Ionicons name={icon} size={16} color={colors.subtitle} style={f.pfx} /> : null}
      <TextInput
        style={f.input}
        placeholderTextColor="rgba(255,255,255,0.22)"
        selectionColor="#8b5cf6"
        {...props}
      />
      {right || null}
    </View>
    {error ? <Text style={f.err}>{error}</Text> : null}
  </View>
);
const f = StyleSheet.create({
  wrap: { marginBottom: 16 },
  label: { color: 'rgba(255,255,255,0.55)', fontSize: 11, fontWeight: '700', letterSpacing: 0.8, marginBottom: 7 },
  box: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    borderRadius: 14, paddingHorizontal: 14, height: 52,
  },
  boxErr: { borderColor: '#f87171' },
  pfx: { marginRight: 10 },
  input: { flex: 1, color: '#fff', fontSize: 15 },
  err: { color: '#f87171', fontSize: 11, marginTop: 5 },
});

export default function LoginScreen({ navigation }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const [twoFA, setTwoFA] = useState(false);   // admin TOTP challenge active
  const [totpCode, setTotpCode] = useState('');

  const handleGoogleLogin = async () => {
    setGoogleLoading(true);
    setErrors({});
    try {
      await GoogleSignin.hasPlayServices();
      const userInfo = await GoogleSignin.signIn();
      const idToken = userInfo.data?.idToken || userInfo.idToken;
      if (!idToken) throw new Error('No ID token received');
      const { data } = await loginGoogle(idToken, 'login');
      await setToken(data.accessToken);
      await AsyncStorage.setItem('user', JSON.stringify(data.user));
      const u = data.user;
      const incomplete = !u.dob || !u.sex || !u.country || !u.height_cm || !u.weight_kg;
      navigation.replace(incomplete ? 'CompleteProfile' : 'MainTabs', incomplete ? { required: true } : undefined);
    } catch (e) {
      if (e.code === statusCodes.SIGN_IN_CANCELLED) {
        // user cancelled — do nothing
      } else if (e.code === statusCodes.IN_PROGRESS) {
        // already signing in
      } else if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        setErrors({ submit: 'Google Play Services not available' });
      } else if (e.response?.status === 404) {
        setErrors({ submit: 'No ECHO account found. Please register first.' });
      } else {
        setErrors({ submit: e.response?.data?.error || 'Google sign-in failed' });
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const validate = () => {
    const errs = {};
    if (!email.trim() || !/\S+@\S+\.\S+/.test(email)) errs.email = 'Enter a valid email';
    if (!password) errs.password = 'Enter your password';
    return errs;
  };

  const handleLogin = async () => {
    const errs = validate();
    if (Object.keys(errs).length) { setErrors(errs); return; }
    setErrors({});
    setLoading(true);
    try {
      const { data } = await loginEmail(email.trim().toLowerCase(), password, twoFA ? totpCode.trim() : undefined);
      // Admin has 2FA on — server asks for the authenticator code before issuing a token.
      if (data.twoFactorRequired) { setTwoFA(true); setLoading(false); return; }
      await setToken(data.accessToken);
      // Admins + management team sign in here too — route by role.
      if (data.isAdmin) {
        await AsyncStorage.setItem('user', JSON.stringify({ admin: true, ...data.admin }));
        const dest = data.admin?.role === 'manager' ? 'ManagementHome' : 'AdminHome';
        navigation.replace(dest, { admin: data.admin });
        return;
      }
      await AsyncStorage.setItem('user', JSON.stringify(data.user));
      navigation.replace('MainTabs');
    } catch (e) {
      setErrors({ submit: e.response?.data?.error || 'Invalid email or password' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <Stars />
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>

        {/* Logo */}
        <View style={s.logoWrap}>
          <Text style={s.logo}>ECHO</Text>
          <View style={s.brandLine}>
            <LinearGradient
              colors={['transparent', '#a855f7', '#ec4899', 'transparent']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={{ flex: 1, borderRadius: 2 }}
            />
          </View>
          <Text style={s.tagline}>the world <Text style={s.italic}>dreamt together</Text></Text>
        </View>

        {/* Card */}
        <LinearGradient
          colors={['rgba(139,92,246,0.45)', 'rgba(236,72,153,0.18)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={s.cardBorder}
        >
          <View style={s.card}>
            <Text style={s.heading}>Welcome back</Text>
            <Text style={s.sub}>Sign in to your account</Text>

          <Field
            label="EMAIL ADDRESS"
            icon="mail-outline"
            value={email}
            onChangeText={v => { setEmail(v); setErrors(e => ({ ...e, email: null, submit: null })); }}
            keyboardType="email-address"
            autoCapitalize="none"
            placeholder="you@email.com"
            error={errors.email}
          />

          <Field
            label="PASSWORD"
            icon="lock-closed-outline"
            value={password}
            onChangeText={v => { setPassword(v); setErrors(e => ({ ...e, password: null, submit: null })); }}
            secureTextEntry={!showPass}
            placeholder="••••••••"
            error={errors.password}
            right={
              <TouchableOpacity onPress={() => setShowPass(v => !v)} style={{ padding: 4 }}>
                <Ionicons name={showPass ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.subtitle} />
              </TouchableOpacity>
            }
          />

          {twoFA && (
            <Field
              label="AUTHENTICATION CODE"
              icon="shield-checkmark-outline"
              value={totpCode}
              onChangeText={v => { setTotpCode(v.replace(/[^0-9]/g, '').slice(0, 6)); setErrors(e => ({ ...e, submit: null })); }}
              keyboardType="number-pad"
              autoCapitalize="none"
              placeholder="6-digit code"
            />
          )}

          {!twoFA && (
            <TouchableOpacity style={s.forgot} onPress={() => navigation.navigate('ForgotPassword')}>
              <Text style={s.forgotTxt}>Forgot password?</Text>
            </TouchableOpacity>
          )}

          {errors.submit ? <Text style={s.submitErr}>{errors.submit}</Text> : null}

          <TouchableOpacity
            style={[s.btn, loading && { opacity: 0.6 }]}
            activeOpacity={0.85}
            disabled={loading}
            onPress={handleLogin}
          >
            <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.btnGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
              {loading
                ? <ActivityIndicator color="#fff" />
                : <Text style={s.btnTxt}>{twoFA ? 'Verify' : 'Login'}</Text>
              }
            </LinearGradient>
          </TouchableOpacity>

          {/* Google Sign-In — native only (no web build) */}
          {isGoogleAvailable && (
            <>
              <View style={s.divRow}>
                <View style={s.divLine} />
                <Text style={s.divTxt}>OR</Text>
                <View style={s.divLine} />
              </View>

              <TouchableOpacity
                style={[s.googleBtn, googleLoading && { opacity: 0.6 }]}
                activeOpacity={0.85}
                onPress={handleGoogleLogin}
                disabled={googleLoading}
              >
                {googleLoading ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <>
                    <Ionicons name="logo-google" size={20} color="#fff" />
                    <Text style={s.googleTxt}>Continue with Google</Text>
                  </>
                )}
              </TouchableOpacity>
            </>
          )}

          <View style={s.divRow}>
            <View style={s.divLine} />
          </View>

            <TouchableOpacity style={s.regBtn} activeOpacity={0.85} onPress={() => navigation.navigate('Register')}>
              <Text style={s.regTxt}>New here? <Text style={s.regHl}>Create account</Text></Text>
            </TouchableOpacity>
          </View>
        </LinearGradient>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 60 },
  logoWrap: { alignItems: 'center', marginBottom: 36 },
  logo: { fontSize: 50, fontWeight: '900', color: '#fff', letterSpacing: 11, paddingLeft: 11, textShadowColor: '#8b5cf6', textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 18 },
  brandLine: { width: 130, height: 2, marginTop: 8, marginBottom: 8 },
  tagline: { color: colors.subtitle, fontSize: 13, letterSpacing: 1, marginTop: 2 },
  italic: { color: '#22d3ee', fontStyle: 'italic', fontWeight: '600' },
  cardBorder: { alignSelf: 'stretch', borderRadius: 25, padding: 1.5 },
  card: { width: '100%', backgroundColor: '#0c0a17', borderRadius: 24, padding: 24 },
  heading: { color: '#fff', fontSize: 24, fontWeight: '900', marginBottom: 4 },
  sub: { color: colors.subtitle, fontSize: 13, marginBottom: 24 },
  forgot: { alignSelf: 'flex-end', marginTop: -8, marginBottom: 20 },
  forgotTxt: { color: colors.accent, fontSize: 12 },
  submitErr: { color: '#f87171', fontSize: 13, textAlign: 'center', marginBottom: 12 },
  btn: { borderRadius: 50, overflow: 'hidden', shadowColor: '#a855f7', shadowOpacity: 0.55, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 10 },
  btnGrad: { alignItems: 'center', justifyContent: 'center', paddingVertical: 16 },
  btnTxt: { color: '#fff', fontSize: 16, fontWeight: '800', letterSpacing: 0.5 },
  divRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 22 },
  divLine: { flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.08)' },
  divTxt: { color: colors.subtitle, fontSize: 11, fontWeight: '700' },
  googleBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)',
    borderRadius: 50, paddingVertical: 14,
  },
  googleIcon: { width: 20, height: 20, borderRadius: 10 },
  googleTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
  regBtn: { alignItems: 'center' },
  regTxt: { color: colors.subtitle, fontSize: 14 },
  regHl: { color: '#8b5cf6', fontWeight: '800' },
});
