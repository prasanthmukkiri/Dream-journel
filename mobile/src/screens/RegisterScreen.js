import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View, Text, TextInput, StyleSheet, TouchableOpacity, ActivityIndicator,
  KeyboardAvoidingView, Platform, ScrollView, Modal, FlatList,
  StatusBar, Dimensions, Image,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Stars from '../components/Stars';
import { GoogleSignin, statusCodes, isGoogleAvailable } from '../services/googleAuth';
import { sendEmailOTP, verifyEmailOTP, register, loginGoogle, checkUsername } from '../services/api';
import { setToken } from '../utils/tokenStore';
import { colors, fontSize, spacing } from '../utils/theme';

const { width } = Dimensions.get('window');

// ── Country + phone-code data ────────────────────────────────────────────────
const COUNTRIES = [
  { name: 'India', flag: '🇮🇳', phone: '+91' },
  { name: 'United States', flag: '🇺🇸', phone: '+1' },
  { name: 'United Kingdom', flag: '🇬🇧', phone: '+44' },
  { name: 'Canada', flag: '🇨🇦', phone: '+1' },
  { name: 'Australia', flag: '🇦🇺', phone: '+61' },
  { name: 'Germany', flag: '🇩🇪', phone: '+49' },
  { name: 'France', flag: '🇫🇷', phone: '+33' },
  { name: 'Japan', flag: '🇯🇵', phone: '+81' },
  { name: 'China', flag: '🇨🇳', phone: '+86' },
  { name: 'South Korea', flag: '🇰🇷', phone: '+82' },
  { name: 'Brazil', flag: '🇧🇷', phone: '+55' },
  { name: 'Mexico', flag: '🇲🇽', phone: '+52' },
  { name: 'Russia', flag: '🇷🇺', phone: '+7' },
  { name: 'Italy', flag: '🇮🇹', phone: '+39' },
  { name: 'Spain', flag: '🇪🇸', phone: '+34' },
  { name: 'Netherlands', flag: '🇳🇱', phone: '+31' },
  { name: 'Sweden', flag: '🇸🇪', phone: '+46' },
  { name: 'Switzerland', flag: '🇨🇭', phone: '+41' },
  { name: 'Singapore', flag: '🇸🇬', phone: '+65' },
  { name: 'UAE', flag: '🇦🇪', phone: '+971' },
  { name: 'Saudi Arabia', flag: '🇸🇦', phone: '+966' },
  { name: 'South Africa', flag: '🇿🇦', phone: '+27' },
  { name: 'Nigeria', flag: '🇳🇬', phone: '+234' },
  { name: 'Pakistan', flag: '🇵🇰', phone: '+92' },
  { name: 'Bangladesh', flag: '🇧🇩', phone: '+880' },
  { name: 'Sri Lanka', flag: '🇱🇰', phone: '+94' },
  { name: 'Nepal', flag: '🇳🇵', phone: '+977' },
  { name: 'Indonesia', flag: '🇮🇩', phone: '+62' },
  { name: 'Philippines', flag: '🇵🇭', phone: '+63' },
  { name: 'Malaysia', flag: '🇲🇾', phone: '+60' },
  { name: 'Thailand', flag: '🇹🇭', phone: '+66' },
  { name: 'Vietnam', flag: '🇻🇳', phone: '+84' },
  { name: 'Turkey', flag: '🇹🇷', phone: '+90' },
  { name: 'Argentina', flag: '🇦🇷', phone: '+54' },
  { name: 'Colombia', flag: '🇨🇴', phone: '+57' },
  { name: 'New Zealand', flag: '🇳🇿', phone: '+64' },
  { name: 'Portugal', flag: '🇵🇹', phone: '+351' },
  { name: 'Poland', flag: '🇵🇱', phone: '+48' },
  { name: 'Other', flag: '🌍', phone: '+00' },
];

// ── Reusable field ────────────────────────────────────────────────────────────
const Field = ({ label, icon, right, error, ...props }) => (
  <View style={fl.wrap}>
    <Text style={fl.label}>{label}</Text>
    <View style={[fl.box, error && fl.boxErr]}>
      {icon ? <Ionicons name={icon} size={15} color={colors.subtitle} style={fl.pfx} /> : null}
      <TextInput style={fl.input} placeholderTextColor="rgba(255,255,255,0.2)" selectionColor="#8b5cf6" {...props} />
      {right || null}
    </View>
    {error ? <Text style={fl.errTxt}>{error}</Text> : null}
  </View>
);
const fl = StyleSheet.create({
  wrap: { marginBottom: 14 },
  label: { color: 'rgba(255,255,255,0.5)', fontSize: 10, fontWeight: '700', letterSpacing: 1, marginBottom: 6 },
  labelOpt: { color: 'rgba(255,255,255,0.35)', fontWeight: '600', letterSpacing: 0 },
  box: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: 14, paddingHorizontal: 14, height: 52 },
  boxErr: { borderColor: '#f87171' },
  pfx: { marginRight: 10 },
  input: { flex: 1, color: '#fff', fontSize: 15 },
  errTxt: { color: '#f87171', fontSize: 10, marginTop: 4 },
});

// ── Pill selector ─────────────────────────────────────────────────────────────
const Pills = ({ options, value, onChange }) => (
  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
    {options.map(o => (
      <TouchableOpacity key={o} onPress={() => onChange(o)}
        style={[pl.pill, value === o && pl.pillOn]}>
        <Text style={[pl.pillTxt, value === o && pl.pillTxtOn]}>{o}</Text>
      </TouchableOpacity>
    ))}
  </View>
);
const pl = StyleSheet.create({
  pill: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 50, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', backgroundColor: 'rgba(255,255,255,0.04)' },
  pillOn: { borderColor: '#8b5cf6', backgroundColor: 'rgba(139,92,246,0.25)' },
  pillTxt: { color: colors.subtitle, fontSize: 13, fontWeight: '600' },
  pillTxtOn: { color: '#fff' },
});

// ── Country / phone-code picker modal ─────────────────────────────────────────
const PickerModal = ({ visible, onClose, onSelect, title }) => {
  const [search, setSearch] = useState('');
  const filtered = COUNTRIES.filter(c => c.name.toLowerCase().includes(search.toLowerCase()));
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={pm.overlay}>
        <View style={pm.sheet}>
          <View style={pm.header}>
            <Text style={pm.title}>{title}</Text>
            <TouchableOpacity onPress={onClose}><Ionicons name="close" size={22} color={colors.subtitle} /></TouchableOpacity>
          </View>
          <View style={[fl.box, { margin: 12 }]}>
            <Ionicons name="search-outline" size={16} color={colors.subtitle} style={fl.pfx} />
            <TextInput style={fl.input} placeholder="Search..." placeholderTextColor="rgba(255,255,255,0.2)"
              value={search} onChangeText={setSearch} selectionColor="#8b5cf6" />
          </View>
          <FlatList
            data={filtered}
            keyExtractor={c => c.name}
            renderItem={({ item }) => (
              <TouchableOpacity style={pm.row} onPress={() => { onSelect(item); onClose(); }}>
                <Text style={pm.flag}>{item.flag}</Text>
                <Text style={pm.cname}>{item.name}</Text>
                <Text style={pm.code}>{item.phone}</Text>
              </TouchableOpacity>
            )}
          />
        </View>
      </View>
    </Modal>
  );
};
const pm = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#12131f', borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '75%', borderTopWidth: 1, borderColor: 'rgba(139,92,246,0.3)' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 18, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.06)' },
  title: { color: '#fff', fontSize: 16, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)' },
  flag: { fontSize: 22, marginRight: 12 },
  cname: { flex: 1, color: '#fff', fontSize: 15 },
  code: { color: colors.subtitle, fontSize: 13 },
});

// ════════════════════════════════════════════════════════════════════════════════
export default function RegisterScreen({ navigation }) {
  const [step, setStep] = useState(1);

  // Step 1
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailOtp, setEmailOtp] = useState('');
  const [emailVerified, setEmailVerified] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [phoneCode, setPhoneCode] = useState('+91');
  const [phone, setPhone] = useState('');

  // Step 2
  const [username, setUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState('idle'); // idle|checking|available|taken|invalid
  const usernameTimer = useRef(null);
  const [dob, setDob] = useState(null);
  const [showDob, setShowDob] = useState(false);
  const [country, setCountry] = useState('');
  const [sex, setSex] = useState('');
  const [height, setHeight] = useState('');
  const [heightUnit, setHeightUnit] = useState('cm');
  const [weight, setWeight] = useState('');
  const [weightUnit, setWeightUnit] = useState('kg');

  // UI
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const [showCountryModal, setShowCountryModal] = useState(false);
  const [showPhoneModal, setShowPhoneModal] = useState(false);

  // ── Username availability ────────────────────────────────────────────────────
  const handleUsernameChange = (val) => {
    const clean = val.toLowerCase().replace(/[^a-z0-9_]/g, '');
    setUsername(clean);
    setErrors(e => ({ ...e, username: null }));
    if (usernameTimer.current) clearTimeout(usernameTimer.current);
    if (clean.length < 3) { setUsernameStatus('idle'); return; }
    setUsernameStatus('checking');
    usernameTimer.current = setTimeout(async () => {
      try {
        const { data } = await checkUsername(clean);
        setUsernameStatus(data.available ? 'available' : 'taken');
        if (!data.available) setErrors(e => ({ ...e, username: 'Username already taken' }));
      } catch { setUsernameStatus('idle'); }
    }, 500);
  };

  // ── Email OTP ────────────────────────────────────────────────────────────────
  const handleSendEmailOTP = async () => {
    if (!/\S+@\S+\.\S+/.test(email)) { setErrors(e => ({ ...e, email: 'Enter valid email' })); return; }
    setLoading(true);
    try {
      const { data } = await sendEmailOTP(email.trim().toLowerCase());
      if (data?.devOtp) setEmailOtp(data.devOtp.toString());
      setEmailOtpSent(true);
      setErrors(e => ({ ...e, email: null }));
    } catch (err) { setErrors(e => ({ ...e, email: err.response?.data?.error || 'Failed to send OTP' })); }
    finally { setLoading(false); }
  };

  const handleVerifyEmailOTP = async () => {
    if (emailOtp.length !== 6) { setErrors(e => ({ ...e, emailOtp: 'Enter 6-digit OTP' })); return; }
    setLoading(true);
    try {
      await verifyEmailOTP(email.trim().toLowerCase(), emailOtp);
      setEmailVerified(true);
      setErrors(e => ({ ...e, emailOtp: null }));
    } catch (err) { setErrors(e => ({ ...e, emailOtp: err.response?.data?.error || 'Invalid OTP' })); }
    finally { setLoading(false); }
  };

  // ── Step 1 → Step 2 ──────────────────────────────────────────────────────────
  const goStep2 = () => {
    const errs = {};
    if (!fullName.trim()) errs.fullName = 'Required';
    if (!emailVerified) errs.email = 'Please verify your email';
    if (password.length < 8) errs.password = 'Minimum 8 characters';
    if (password !== confirmPass) errs.confirmPass = 'Passwords do not match';
    if (Object.keys(errs).length) { setErrors(errs); return; }
    setErrors({});
    setStep(2);
  };

  // ── Final Submit ─────────────────────────────────────────────────────────────
  const handleRegister = async () => {
    const errs = {};
    if (!username.trim()) errs.username = 'Required';
    if (!dob) errs.dob = 'Required';
    if (!country) errs.country = 'Required';
    if (!sex) errs.sex = 'Required';
    if (!height) errs.height = 'Required';
    if (!weight) errs.weight = 'Required';
    if (Object.keys(errs).length) { setErrors(errs); return; }

    setLoading(true);
    try {
      const heightCm = heightUnit === 'cm' ? parseFloat(height) : parseFloat(height) * 30.48;
      const weightKg = weightUnit === 'kg' ? parseFloat(weight) : parseFloat(weight) * 0.453592;
      const { data } = await register({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
        phone: phone.trim() ? `${phoneCode}${phone.trim()}` : '',
        username: username.trim().toLowerCase(),
        dob: dob?.toISOString().split('T')[0],
        country,
        sex,
        heightCm,
        weightKg,
      });
      await setToken(data.accessToken); await AsyncStorage.setItem('user', JSON.stringify(data.user));
      navigation.replace('Interests'); // new account → pick interests to seed the feed
    } catch (err) {
      setErrors({ submit: err.response?.data?.error || 'Registration failed. Try again.' });
    } finally { setLoading(false); }
  };

  const EyeBtn = ({ show, toggle }) => (
    <TouchableOpacity onPress={toggle} style={{ padding: 4 }}>
      <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.subtitle} />
    </TouchableOpacity>
  );

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <Stars />

      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => step === 2 ? setStep(1) : navigation.goBack()}>
          <Ionicons name="chevron-back" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={s.headerCenter}>
          <Text style={s.headerTitle}>{step === 1 ? 'Create Account' : 'Almost Done'}</Text>
          <Text style={s.headerSub}>Step {step} of 2</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      {/* Progress bar */}
      <View style={s.progressTrack}>
        <View style={[s.progressFill, { width: `${step * 50}%` }]} />
      </View>

      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>

        {step === 1 ? (
          <View style={s.card}>
            <Text style={s.stepLabel}>BASIC INFORMATION</Text>

            {/* Full Name */}
            <Field label="FULL NAME" icon="person-outline" value={fullName}
              onChangeText={setFullName} placeholder="Your full name"
              autoCapitalize="words" error={errors.fullName} />

            {/* Email + OTP */}
            <View style={fl.wrap}>
              <Text style={fl.label}>EMAIL ADDRESS</Text>
              <View style={[fl.box, errors.email && fl.boxErr]}>
                <Ionicons name="mail-outline" size={15} color={colors.subtitle} style={fl.pfx} />
                <TextInput style={fl.input} value={email} onChangeText={v => { setEmail(v); setEmailVerified(false); setEmailOtpSent(false); }}
                  placeholder="you@email.com" keyboardType="email-address" autoCapitalize="none"
                  placeholderTextColor="rgba(255,255,255,0.2)" selectionColor="#8b5cf6"
                  editable={!emailVerified} />
                {emailVerified ? (
                  <View style={s.verifiedBadge}>
                    <Ionicons name="checkmark-circle" size={16} color="#22d3ee" />
                    <Text style={s.verifiedTxt}>Verified</Text>
                  </View>
                ) : (
                  <TouchableOpacity onPress={handleSendEmailOTP} disabled={loading} style={s.sendBtn}>
                    <Text style={s.sendTxt}>{emailOtpSent ? 'Resend' : 'Send OTP'}</Text>
                  </TouchableOpacity>
                )}
              </View>
              {errors.email ? <Text style={fl.errTxt}>{errors.email}</Text> : null}
            </View>

            {/* Email OTP input */}
            {emailOtpSent && !emailVerified && (
              <View style={fl.wrap}>
                <Text style={fl.label}>EMAIL OTP</Text>
                <View style={[fl.box, errors.emailOtp && fl.boxErr]}>
                  <Ionicons name="keypad-outline" size={15} color={colors.subtitle} style={fl.pfx} />
                  <TextInput style={fl.input} value={emailOtp} onChangeText={setEmailOtp}
                    placeholder="6-digit code" keyboardType="numeric" maxLength={6}
                    placeholderTextColor="rgba(255,255,255,0.2)" selectionColor="#8b5cf6" />
                  <TouchableOpacity onPress={handleVerifyEmailOTP} disabled={loading} style={s.sendBtn}>
                    {loading ? <ActivityIndicator size="small" color={colors.accent} /> : <Text style={s.sendTxt}>Verify</Text>}
                  </TouchableOpacity>
                </View>
                {errors.emailOtp ? <Text style={fl.errTxt}>{errors.emailOtp}</Text> : null}
              </View>
            )}

            {/* Password */}
            <Field label="PASSWORD" icon="lock-closed-outline" value={password}
              onChangeText={setPassword} secureTextEntry={!showPass}
              placeholder="Min. 8 characters" error={errors.password}
              right={<EyeBtn show={showPass} toggle={() => setShowPass(v => !v)} />} />

            {/* Confirm Password */}
            <Field label="CONFIRM PASSWORD" icon="lock-closed-outline" value={confirmPass}
              onChangeText={setConfirmPass} secureTextEntry={!showConfirmPass}
              placeholder="Re-enter password" error={errors.confirmPass}
              right={<EyeBtn show={showConfirmPass} toggle={() => setShowConfirmPass(v => !v)} />} />

            {/* Phone */}
            <View style={fl.wrap}>
              <Text style={fl.label}>MOBILE NUMBER <Text style={fl.labelOpt}>(optional)</Text></Text>
              <View style={[fl.box, errors.phone && fl.boxErr]}>
                <TouchableOpacity onPress={() => setShowPhoneModal(true)} style={s.codeBtn}>
                  <Text style={s.codeTxt}>{phoneCode}</Text>
                  <Ionicons name="chevron-down" size={12} color={colors.subtitle} />
                </TouchableOpacity>
                <View style={s.codeSep} />
                <TextInput style={fl.input} value={phone} onChangeText={setPhone}
                  placeholder="Mobile number" keyboardType="phone-pad"
                  placeholderTextColor="rgba(255,255,255,0.2)" selectionColor="#8b5cf6" />
              </View>
              {errors.phone ? <Text style={fl.errTxt}>{errors.phone}</Text> : null}
            </View>

            <TouchableOpacity style={[s.btn, loading && { opacity: 0.6 }]} onPress={goStep2} disabled={loading} activeOpacity={0.85}>
              <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.btnGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                <Text style={s.btnTxt}>Continue</Text>
                <Ionicons name="arrow-forward" size={18} color="#fff" />
              </LinearGradient>
            </TouchableOpacity>

            {isGoogleAvailable && (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 16 }}>
                  <View style={{ flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.07)' }} />
                  <Text style={{ color: colors.subtitle, fontSize: 11, fontWeight: '700' }}>OR</Text>
                  <View style={{ flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.07)' }} />
                </View>

                <TouchableOpacity
                  style={[s.googleBtn]}
                  activeOpacity={0.85}
                  onPress={async () => {
                    try {
                      await GoogleSignin.hasPlayServices();
                      const info = await GoogleSignin.signIn();
                      const idToken = info.data?.idToken || info.idToken;
                      const { data } = await loginGoogle(idToken, 'register');
                      await setToken(data.accessToken); await AsyncStorage.setItem('user', JSON.stringify(data.user));
                      navigation.replace('CompleteProfile', { required: true });
                    } catch (_) {}
                  }}
                >
                  <Ionicons name="logo-google" size={20} color="#fff" />
                  <Text style={s.googleTxt}>Sign up with Google</Text>
                </TouchableOpacity>
              </>
            )}

            <TouchableOpacity style={s.loginLink} onPress={() => navigation.navigate('Login')}>
              <Text style={s.loginLinkTxt}>Already have an account? <Text style={s.loginLinkHl}>Login</Text></Text>
            </TouchableOpacity>
          </View>

        ) : (
          <View style={s.card}>
            <Text style={s.stepLabel}>PROFILE DETAILS</Text>

            {/* Username */}
            <View style={fl.wrap}>
              <Text style={fl.label}>USERNAME</Text>
              <View style={[fl.box, errors.username && fl.boxErr, usernameStatus === 'available' && { borderColor: '#22c55e' }]}>
                <Text style={s.atSign}>@</Text>
                <TextInput style={fl.input} value={username} onChangeText={handleUsernameChange}
                  placeholder="choose_a_username" autoCapitalize="none"
                  placeholderTextColor="rgba(255,255,255,0.2)" selectionColor="#8b5cf6" />
                {usernameStatus === 'checking' && <ActivityIndicator size="small" color={colors.subtitle} />}
                {usernameStatus === 'available' && <Ionicons name="checkmark-circle" size={20} color="#22c55e" />}
                {usernameStatus === 'taken' && <Ionicons name="close-circle" size={20} color="#f87171" />}
              </View>
              {usernameStatus === 'available' && <Text style={{ color: '#22c55e', fontSize: 10, marginTop: 4 }}>Username available</Text>}
              {errors.username ? <Text style={fl.errTxt}>{errors.username}</Text> : null}
            </View>

            {/* DOB */}
            <View style={fl.wrap}>
              <Text style={fl.label}>DATE OF BIRTH</Text>
              <TouchableOpacity style={[fl.box, errors.dob && fl.boxErr]} onPress={() => setShowDob(true)}>
                <Ionicons name="calendar-outline" size={15} color={colors.subtitle} style={fl.pfx} />
                <Text style={[fl.input, !dob && { color: 'rgba(255,255,255,0.2)' }]}>
                  {dob ? dob.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Select date of birth'}
                </Text>
                <Ionicons name="chevron-down" size={15} color={colors.subtitle} />
              </TouchableOpacity>
              {errors.dob ? <Text style={fl.errTxt}>{errors.dob}</Text> : null}
            </View>

            {/* Country */}
            <View style={fl.wrap}>
              <Text style={fl.label}>COUNTRY</Text>
              <TouchableOpacity style={[fl.box, errors.country && fl.boxErr]} onPress={() => setShowCountryModal(true)}>
                <Ionicons name="earth-outline" size={15} color={colors.subtitle} style={fl.pfx} />
                <Text style={[fl.input, !country && { color: 'rgba(255,255,255,0.2)' }]}>
                  {country || 'Select your country'}
                </Text>
                <Ionicons name="chevron-down" size={15} color={colors.subtitle} />
              </TouchableOpacity>
              {errors.country ? <Text style={fl.errTxt}>{errors.country}</Text> : null}
            </View>

            {/* Sex */}
            <View style={fl.wrap}>
              <Text style={fl.label}>SEX</Text>
              <Pills options={['Male', 'Female', 'Non-binary', 'Prefer not to say']} value={sex} onChange={setSex} />
              {errors.sex ? <Text style={[fl.errTxt, { marginTop: -8 }]}>{errors.sex}</Text> : null}
            </View>

            {/* Height + Weight row */}
            <View style={s.hwRow}>
              <View style={{ flex: 1 }}>
                <Text style={fl.label}>HEIGHT</Text>
                <View style={[fl.box, errors.height && fl.boxErr]}>
                  <TextInput style={fl.input} value={height} onChangeText={setHeight}
                    placeholder="e.g. 170" keyboardType="numeric"
                    placeholderTextColor="rgba(255,255,255,0.2)" selectionColor="#8b5cf6" />
                  <View style={s.unitToggle}>
                    {['cm', 'ft'].map(u => (
                      <TouchableOpacity key={u} onPress={() => setHeightUnit(u)} style={[s.unitBtn, heightUnit === u && s.unitBtnOn]}>
                        <Text style={[s.unitTxt, heightUnit === u && s.unitTxtOn]}>{u}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
                {errors.height ? <Text style={fl.errTxt}>{errors.height}</Text> : null}
              </View>

              <View style={{ width: 12 }} />

              <View style={{ flex: 1 }}>
                <Text style={fl.label}>WEIGHT</Text>
                <View style={[fl.box, errors.weight && fl.boxErr]}>
                  <TextInput style={fl.input} value={weight} onChangeText={setWeight}
                    placeholder="e.g. 65" keyboardType="numeric"
                    placeholderTextColor="rgba(255,255,255,0.2)" selectionColor="#8b5cf6" />
                  <View style={s.unitToggle}>
                    {['kg', 'lb'].map(u => (
                      <TouchableOpacity key={u} onPress={() => setWeightUnit(u)} style={[s.unitBtn, weightUnit === u && s.unitBtnOn]}>
                        <Text style={[s.unitTxt, weightUnit === u && s.unitTxtOn]}>{u}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
                {errors.weight ? <Text style={fl.errTxt}>{errors.weight}</Text> : null}
              </View>
            </View>

            {errors.submit ? <Text style={[fl.errTxt, { textAlign: 'center', marginBottom: 12 }]}>{errors.submit}</Text> : null}

            <TouchableOpacity style={[s.btn, loading && { opacity: 0.6 }]} onPress={handleRegister} disabled={loading} activeOpacity={0.85}>
              <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.btnGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                {loading ? <ActivityIndicator color="#fff" /> : (
                  <>
                    <Text style={s.btnTxt}>Create Account</Text>
                    <Ionicons name="sparkles" size={18} color="#fff" />
                  </>
                )}
              </LinearGradient>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* DOB Picker */}
      {Platform.OS === 'android' && showDob && (
        <DateTimePicker value={dob || new Date(2000, 0, 1)} mode="date" display="calendar"
          maximumDate={new Date()} minimumDate={new Date(1920, 0, 1)}
          onChange={(e, d) => { setShowDob(false); if (e.type !== 'dismissed' && d) setDob(d); }} />
      )}
      {Platform.OS === 'ios' && (
        <Modal visible={showDob} transparent animationType="slide">
          <View style={pm.overlay}>
            <View style={pm.sheet}>
              <View style={pm.header}>
                <TouchableOpacity onPress={() => setShowDob(false)}><Text style={{ color: colors.subtitle, fontSize: 15 }}>Cancel</Text></TouchableOpacity>
                <Text style={pm.title}>Date of Birth</Text>
                <TouchableOpacity onPress={() => setShowDob(false)}><Text style={{ color: '#8b5cf6', fontSize: 15, fontWeight: '700' }}>Done</Text></TouchableOpacity>
              </View>
              <DateTimePicker value={dob || new Date(2000, 0, 1)} mode="date" display="spinner"
                maximumDate={new Date()} minimumDate={new Date(1920, 0, 1)}
                onChange={(e, d) => { if (d) setDob(d); }}
                style={{ backgroundColor: '#1a1b2e' }} textColor="#fff" />
            </View>
          </View>
        </Modal>
      )}

      {/* Country picker */}
      <PickerModal visible={showCountryModal} title="Select Country"
        onClose={() => setShowCountryModal(false)}
        onSelect={c => setCountry(c.name)} />

      {/* Phone code picker */}
      <PickerModal visible={showPhoneModal} title="Country Code"
        onClose={() => setShowPhoneModal(false)}
        onSelect={c => setPhoneCode(c.phone)} />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 52, paddingBottom: 12 },
  backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(139,92,246,0.15)', alignItems: 'center', justifyContent: 'center' },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  headerSub: { color: colors.subtitle, fontSize: 12, marginTop: 2 },
  progressTrack: { height: 3, backgroundColor: 'rgba(255,255,255,0.07)', marginHorizontal: 16, borderRadius: 4, marginBottom: 8 },
  progressFill: { height: '100%', borderRadius: 4, backgroundColor: '#8b5cf6' },
  scroll: { paddingHorizontal: 16, paddingBottom: 50 },
  card: { backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 24, padding: 20, borderWidth: 1, borderColor: 'rgba(139,92,246,0.15)', marginTop: 8 },
  stepLabel: { color: 'rgba(139,92,246,0.7)', fontSize: 10, fontWeight: '800', letterSpacing: 2, marginBottom: 18 },
  verifiedBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  verifiedTxt: { color: '#22d3ee', fontSize: 12, fontWeight: '700' },
  sendBtn: { backgroundColor: 'rgba(139,92,246,0.25)', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  sendTxt: { color: '#a78bfa', fontSize: 12, fontWeight: '700' },
  codeBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 10 },
  codeTxt: { color: '#fff', fontSize: 14, fontWeight: '700' },
  codeSep: { width: 1, height: 22, backgroundColor: 'rgba(255,255,255,0.12)', marginRight: 10 },
  atSign: { color: colors.accent, fontSize: 17, fontWeight: '800', marginRight: 2 },
  hwRow: { flexDirection: 'row', marginBottom: 4 },
  unitToggle: { flexDirection: 'row', gap: 2 },
  unitBtn: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6 },
  unitBtnOn: { backgroundColor: 'rgba(139,92,246,0.4)' },
  unitTxt: { color: colors.subtitle, fontSize: 11, fontWeight: '700' },
  unitTxtOn: { color: '#fff' },
  btn: { borderRadius: 50, overflow: 'hidden', marginTop: 8 },
  btnGrad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 16 },
  btnTxt: { color: '#fff', fontSize: 16, fontWeight: '800' },
  googleBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)', borderRadius: 50, paddingVertical: 14, marginBottom: 4 },
  googleIcon: { width: 20, height: 20, borderRadius: 10 },
  googleTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
  loginLink: { alignItems: 'center', marginTop: 16 },
  loginLinkTxt: { color: colors.subtitle, fontSize: 13 },
  loginLinkHl: { color: '#8b5cf6', fontWeight: '800' },
});
