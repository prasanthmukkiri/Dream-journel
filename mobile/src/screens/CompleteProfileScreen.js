import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TextInput, StyleSheet, TouchableOpacity, ActivityIndicator,
  KeyboardAvoidingView, Platform, ScrollView, Modal, FlatList, StatusBar,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Stars from '../components/Stars';
import { updateProfile, checkUsername } from '../services/api';
import { colors, fontSize, spacing } from '../utils/theme';

const COUNTRIES = [
  { name: 'India', flag: '🇮🇳' }, { name: 'United States', flag: '🇺🇸' },
  { name: 'United Kingdom', flag: '🇬🇧' }, { name: 'Canada', flag: '🇨🇦' },
  { name: 'Australia', flag: '🇦🇺' }, { name: 'Germany', flag: '🇩🇪' },
  { name: 'France', flag: '🇫🇷' }, { name: 'Japan', flag: '🇯🇵' },
  { name: 'China', flag: '🇨🇳' }, { name: 'South Korea', flag: '🇰🇷' },
  { name: 'Brazil', flag: '🇧🇷' }, { name: 'Mexico', flag: '🇲🇽' },
  { name: 'Russia', flag: '🇷🇺' }, { name: 'Italy', flag: '🇮🇹' },
  { name: 'Spain', flag: '🇪🇸' }, { name: 'Netherlands', flag: '🇳🇱' },
  { name: 'Singapore', flag: '🇸🇬' }, { name: 'UAE', flag: '🇦🇪' },
  { name: 'Saudi Arabia', flag: '🇸🇦' }, { name: 'South Africa', flag: '🇿🇦' },
  { name: 'Nigeria', flag: '🇳🇬' }, { name: 'Pakistan', flag: '🇵🇰' },
  { name: 'Bangladesh', flag: '🇧🇩' }, { name: 'Sri Lanka', flag: '🇱🇰' },
  { name: 'Nepal', flag: '🇳🇵' }, { name: 'Indonesia', flag: '🇮🇩' },
  { name: 'Philippines', flag: '🇵🇭' }, { name: 'Malaysia', flag: '🇲🇾' },
  { name: 'Thailand', flag: '🇹🇭' }, { name: 'Vietnam', flag: '🇻🇳' },
  { name: 'Turkey', flag: '🇹🇷' }, { name: 'Egypt', flag: '🇪🇬' },
  { name: 'Argentina', flag: '🇦🇷' }, { name: 'Colombia', flag: '🇨🇴' },
  { name: 'Portugal', flag: '🇵🇹' }, { name: 'Sweden', flag: '🇸🇪' },
  { name: 'Switzerland', flag: '🇨🇭' }, { name: 'New Zealand', flag: '🇳🇿' },
  { name: 'Other', flag: '🌍' },
];

const SEX_OPTIONS = ['Male', 'Female', 'Non-binary', 'Prefer not to say'];

const Field = ({ label, icon, error, children }) => (
  <View style={f.wrap}>
    <Text style={f.label}>{label}</Text>
    <View style={[f.box, error && f.boxErr]}>
      {icon ? <Ionicons name={icon} size={16} color={colors.subtitle} style={f.pfx} /> : null}
      {children}
    </View>
    {error ? <Text style={f.err}>{error}</Text> : null}
  </View>
);
const f = StyleSheet.create({
  wrap: { marginBottom: 16 },
  label: { color: 'rgba(255,255,255,0.55)', fontSize: 11, fontWeight: '700', letterSpacing: 0.8, marginBottom: 7 },
  box: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: 14, paddingHorizontal: 14, minHeight: 52 },
  boxErr: { borderColor: '#f87171' },
  pfx: { marginRight: 10 },
  err: { color: '#f87171', fontSize: 11, marginTop: 5 },
});

export default function CompleteProfileScreen({ navigation, route }) {
  const required = route.params?.required ?? false;

  const [username, setUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState('idle');
  const usernameTimer = useRef(null);
  const [dob, setDob] = useState(null);
  const [showDob, setShowDob] = useState(false);
  const [country, setCountry] = useState('');
  const [sex, setSex] = useState('');
  const [heightVal, setHeightVal] = useState('');
  const [heightUnit, setHeightUnit] = useState('cm');
  const [weightVal, setWeightVal] = useState('');
  const [weightUnit, setWeightUnit] = useState('kg');
  const [showCountry, setShowCountry] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    (async () => {
      const raw = await AsyncStorage.getItem('user');
      if (!raw) return;
      const u = JSON.parse(raw);
      if (u.username) setUsername(u.username);
      if (u.dob) setDob(new Date(u.dob));
      if (u.country) setCountry(u.country);
      if (u.sex) setSex(u.sex);
      if (u.height_cm) setHeightVal(String(u.height_cm));
      if (u.weight_kg) setWeightVal(String(u.weight_kg));
    })();
  }, []);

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

  const filteredCountries = COUNTRIES.filter(c =>
    c.name.toLowerCase().includes(countrySearch.toLowerCase())
  );

  const toCm = (val, unit) => {
    if (!val) return null;
    const n = parseFloat(val);
    if (isNaN(n)) return null;
    if (unit === 'cm') return Math.round(n);
    const [ft, in_] = val.split("'");
    const feet = parseFloat(ft) || 0;
    const inches = parseFloat(in_) || 0;
    return Math.round(feet * 30.48 + inches * 2.54);
  };
  const toKg = (val, unit) => {
    if (!val) return null;
    const n = parseFloat(val);
    if (isNaN(n)) return null;
    return unit === 'kg' ? Math.round(n) : Math.round(n * 0.453592);
  };

  const validate = () => {
    const e = {};
    if (!username.trim() || username.trim().length < 3) e.username = 'Min 3 characters';
    if (!/^[a-z0-9_]+$/.test(username.trim())) e.username = 'Lowercase letters, numbers, underscores only';
    if (!dob) e.dob = 'Required';
    if (!country) e.country = 'Required';
    if (!sex) e.sex = 'Required';
    if (!heightVal) e.height = 'Required';
    if (!weightVal) e.weight = 'Required';
    return e;
  };

  const handleSave = async () => {
    const e = validate();
    if (Object.keys(e).length) { setErrors(e); return; }
    setLoading(true);
    try {
      const payload = {
        username: username.trim(),
        dob: dob.toISOString().split('T')[0],
        country,
        sex,
        heightCm: toCm(heightVal, heightUnit),
        weightKg: toKg(weightVal, weightUnit),
      };
      await updateProfile(payload);
      const stored = JSON.parse(await AsyncStorage.getItem('user') || '{}');
      await AsyncStorage.setItem('user', JSON.stringify({ ...stored, ...payload }));
      if (required) {
        navigation.replace('Interests'); // new signup → pick interests to seed the feed
      } else {
        navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs');
      }
    } catch (err) {
      setErrors({ submit: err.response?.data?.error || 'Failed to save' });
    } finally {
      setLoading(false);
    }
  };

  const dobLabel = dob ? dob.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Select date';

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <Stars />
      <View style={s.bar}>
        {!required && (
          <TouchableOpacity style={s.backBtn} onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs')}>
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </TouchableOpacity>
        )}
        <Text style={s.title}>{required ? 'Complete Your Profile' : 'Personal Information'}</Text>
        <View style={{ width: 42 }} />
      </View>
      {required && (
        <Text style={s.subtitle}>Just a few more details to set up your Hallune account</Text>
      )}

      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={s.card}>

          {/* Username */}
          <View style={f.wrap}>
            <Text style={f.label}>USERNAME</Text>
            <View style={[f.box, errors.username && f.boxErr, usernameStatus === 'available' && { borderColor: '#22c55e' }]}>
              <Ionicons name="at-outline" size={16} color={colors.subtitle} style={f.pfx} />
              <TextInput
                style={f2.input}
                value={username}
                onChangeText={handleUsernameChange}
                placeholder="your_username"
                placeholderTextColor="rgba(255,255,255,0.22)"
                autoCapitalize="none"
              />
              {usernameStatus === 'checking' && <ActivityIndicator size="small" color={colors.subtitle} />}
              {usernameStatus === 'available' && <Ionicons name="checkmark-circle" size={20} color="#22c55e" />}
              {usernameStatus === 'taken' && <Ionicons name="close-circle" size={20} color="#f87171" />}
            </View>
            {usernameStatus === 'available' && <Text style={{ color: '#22c55e', fontSize: 11, marginTop: 4 }}>Username available</Text>}
            {errors.username ? <Text style={f.err}>{errors.username}</Text> : null}
          </View>

          {/* DOB */}
          <Field label="DATE OF BIRTH" icon="calendar-outline" error={errors.dob}>
            <TouchableOpacity style={f2.touchRow} onPress={() => setShowDob(true)}>
              <Text style={[f2.touchTxt, !dob && { color: 'rgba(255,255,255,0.22)' }]}>{dobLabel}</Text>
              <Ionicons name="chevron-down" size={16} color={colors.subtitle} />
            </TouchableOpacity>
          </Field>
          {showDob && Platform.OS === 'android' && (
            <DateTimePicker
              value={dob || new Date(2000, 0, 1)}
              mode="date" display="calendar"
              maximumDate={new Date()} minimumDate={new Date(1920, 0, 1)}
              onChange={(e, d) => { setShowDob(false); if (d) { setDob(d); setErrors(v => ({ ...v, dob: null })); } }}
            />
          )}

          {/* Country */}
          <Field label="COUNTRY" icon="earth-outline" error={errors.country}>
            <TouchableOpacity style={f2.touchRow} onPress={() => setShowCountry(true)}>
              <Text style={[f2.touchTxt, !country && { color: 'rgba(255,255,255,0.22)' }]}>
                {country ? `${COUNTRIES.find(c => c.name === country)?.flag || '🌍'} ${country}` : 'Select country'}
              </Text>
              <Ionicons name="chevron-down" size={16} color={colors.subtitle} />
            </TouchableOpacity>
          </Field>

          {/* Sex */}
          <View style={{ marginBottom: 16 }}>
            <Text style={f.label}>SEX</Text>
            <View style={s.pills}>
              {SEX_OPTIONS.map(opt => (
                <TouchableOpacity
                  key={opt}
                  style={[s.pill, sex === opt && s.pillActive]}
                  onPress={() => { setSex(opt); setErrors(e => ({ ...e, sex: null })); }}
                >
                  <Text style={[s.pillTxt, sex === opt && s.pillTxtActive]}>{opt}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {errors.sex ? <Text style={f.err}>{errors.sex}</Text> : null}
          </View>

          {/* Height */}
          <View style={{ marginBottom: 16 }}>
            <View style={s.labelRow}>
              <Text style={f.label}>HEIGHT</Text>
              <View style={s.unitToggle}>
                {['cm', 'ft'].map(u => (
                  <TouchableOpacity key={u} style={[s.unit, heightUnit === u && s.unitActive]} onPress={() => setHeightUnit(u)}>
                    <Text style={[s.unitTxt, heightUnit === u && s.unitTxtActive]}>{u}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            <View style={[f.box, errors.height && f.boxErr]}>
              <Ionicons name="body-outline" size={16} color={colors.subtitle} style={f.pfx} />
              <TextInput
                style={f2.input}
                value={heightVal}
                onChangeText={v => { setHeightVal(v); setErrors(e => ({ ...e, height: null })); }}
                placeholder={heightUnit === 'cm' ? "e.g. 170" : "e.g. 5'7\""}
                placeholderTextColor="rgba(255,255,255,0.22)"
                keyboardType="decimal-pad"
              />
            </View>
            {errors.height ? <Text style={f.err}>{errors.height}</Text> : null}
          </View>

          {/* Weight */}
          <View style={{ marginBottom: 16 }}>
            <View style={s.labelRow}>
              <Text style={f.label}>WEIGHT</Text>
              <View style={s.unitToggle}>
                {['kg', 'lb'].map(u => (
                  <TouchableOpacity key={u} style={[s.unit, weightUnit === u && s.unitActive]} onPress={() => setWeightUnit(u)}>
                    <Text style={[s.unitTxt, weightUnit === u && s.unitTxtActive]}>{u}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            <View style={[f.box, errors.weight && f.boxErr]}>
              <Ionicons name="fitness-outline" size={16} color={colors.subtitle} style={f.pfx} />
              <TextInput
                style={f2.input}
                value={weightVal}
                onChangeText={v => { setWeightVal(v); setErrors(e => ({ ...e, weight: null })); }}
                placeholder={weightUnit === 'kg' ? "e.g. 65" : "e.g. 143"}
                placeholderTextColor="rgba(255,255,255,0.22)"
                keyboardType="decimal-pad"
              />
            </View>
            {errors.weight ? <Text style={f.err}>{errors.weight}</Text> : null}
          </View>

          {errors.submit ? <Text style={s.submitErr}>{errors.submit}</Text> : null}

          <TouchableOpacity style={s.btn} onPress={handleSave} disabled={loading} activeOpacity={0.85}>
            <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.btnGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnTxt}>{required ? 'Enter Hallune' : 'Save Changes'}</Text>}
            </LinearGradient>
          </TouchableOpacity>

          {required && (
            <TouchableOpacity style={{ alignItems: 'center', marginTop: 16 }} onPress={() => navigation.replace('MainTabs')}>
              <Text style={{ color: colors.subtitle, fontSize: 13 }}>Skip for now</Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      {/* Country picker modal */}
      <Modal visible={showCountry} animationType="slide" transparent>
        <View style={s.modal}>
          <View style={s.modalSheet}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Select Country</Text>
              <TouchableOpacity onPress={() => { setShowCountry(false); setCountrySearch(''); }}>
                <Ionicons name="close" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>
            <View style={s.searchBox}>
              <Ionicons name="search" size={16} color={colors.subtitle} />
              <TextInput
                style={s.searchInput}
                value={countrySearch}
                onChangeText={setCountrySearch}
                placeholder="Search..."
                placeholderTextColor="rgba(255,255,255,0.3)"
              />
            </View>
            <FlatList
              data={filteredCountries}
              keyExtractor={i => i.name}
              renderItem={({ item }) => (
                <TouchableOpacity style={s.countryRow} onPress={() => { setCountry(item.name); setErrors(e => ({ ...e, country: null })); setShowCountry(false); setCountrySearch(''); }}>
                  <Text style={s.countryFlag}>{item.flag}</Text>
                  <Text style={s.countryName}>{item.name}</Text>
                  {country === item.name && <Ionicons name="checkmark" size={18} color={colors.accent} />}
                </TouchableOpacity>
              )}
            />
          </View>
        </View>
      </Modal>

      {/* iOS DOB picker */}
      {Platform.OS === 'ios' && showDob && (
        <Modal visible transparent animationType="slide">
          <View style={s.modal}>
            <View style={[s.modalSheet, { padding: 20 }]}>
              <DateTimePicker
                value={dob || new Date(2000, 0, 1)}
                mode="date" display="spinner"
                maximumDate={new Date()} minimumDate={new Date(1920, 0, 1)}
                onChange={(e, d) => { if (d) { setDob(d); setErrors(v => ({ ...v, dob: null })); } }}
                textColor="#fff"
              />
              <TouchableOpacity style={s.btn} onPress={() => setShowDob(false)}>
                <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.btnGrad}>
                  <Text style={s.btnTxt}>Done</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      )}
    </KeyboardAvoidingView>
  );
}

const f2 = StyleSheet.create({
  input: { flex: 1, color: '#fff', fontSize: 15 },
  touchRow: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14 },
  touchTxt: { color: '#fff', fontSize: 15 },
});

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(139,92,246,0.15)' },
  backBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(139,92,246,0.12)', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontSize: 18, fontWeight: '900' },
  subtitle: { color: 'rgba(255,255,255,0.5)', fontSize: 13, textAlign: 'center', marginTop: 8, marginBottom: 4, paddingHorizontal: 40 },
  scroll: { paddingHorizontal: 20, paddingVertical: 20, paddingBottom: 60 },
  card: { backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 24, padding: 20, borderWidth: 1, borderColor: 'rgba(139,92,246,0.2)' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  pill: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 50, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  pillActive: { backgroundColor: 'rgba(139,92,246,0.25)', borderColor: '#8b5cf6' },
  pillTxt: { color: 'rgba(255,255,255,0.5)', fontSize: 13, fontWeight: '600' },
  pillTxtActive: { color: '#fff' },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 7 },
  unitToggle: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 20, overflow: 'hidden' },
  unit: { paddingHorizontal: 14, paddingVertical: 5 },
  unitActive: { backgroundColor: '#7c3aed' },
  unitTxt: { color: 'rgba(255,255,255,0.4)', fontSize: 12, fontWeight: '700' },
  unitTxtActive: { color: '#fff' },
  submitErr: { color: '#f87171', fontSize: 13, textAlign: 'center', marginBottom: 12 },
  btn: { borderRadius: 50, overflow: 'hidden', marginTop: 8 },
  btnGrad: { alignItems: 'center', justifyContent: 'center', paddingVertical: 16 },
  btnTxt: { color: '#fff', fontSize: 16, fontWeight: '800' },
  modal: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#0f0f1a', borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, borderColor: 'rgba(139,92,246,0.3)', maxHeight: '80%' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.06)' },
  modalTitle: { color: '#fff', fontSize: 16, fontWeight: '800' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, margin: 12, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  searchInput: { flex: 1, color: '#fff', fontSize: 14 },
  countryRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)' },
  countryFlag: { fontSize: 22 },
  countryName: { flex: 1, color: '#fff', fontSize: 15 },
});
