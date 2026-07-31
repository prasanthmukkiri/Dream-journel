import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TextInput, StyleSheet, TouchableOpacity, ActivityIndicator,
  ScrollView, Platform, StatusBar, Alert, KeyboardAvoidingView,
} from 'react-native';
import { Image as FastImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { updateProfile, checkUsername, uploadAvatar } from '../services/api';
import { sanitizeUsername, validateUsername, USERNAME_MAX, USERNAME_HINT } from '../utils/username';
import Stars from '../components/Stars';
import { colors, fontSize, spacing, borderRadius } from '../utils/theme';

const LINK_ICONS = {
  instagram: 'logo-instagram',
  twitter: 'logo-twitter',
  youtube: 'logo-youtube',
  website: 'globe-outline',
  tiktok: 'musical-notes-outline',
  linkedin: 'logo-linkedin',
  other: 'link-outline',
};

const LINK_LABELS = ['Instagram', 'Twitter', 'YouTube', 'Website', 'TikTok', 'LinkedIn', 'Other'];

export default function EditProfileScreen({ navigation }) {
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [avatar, setAvatar] = useState('');
  const [links, setLinks] = useState([]);
  const [usernameStatus, setUsernameStatus] = useState('idle');
  const [originalUsername, setOriginalUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [errors, setErrors] = useState({});
  const usernameTimer = useRef(null);

  useEffect(() => {
    (async () => {
      const raw = await AsyncStorage.getItem('user');
      if (!raw) return;
      const u = JSON.parse(raw);
      setFullName(u.full_name || '');
      setUsername(u.username || '');
      setOriginalUsername(u.username || '');
      setBio(u.bio || '');
      setAvatar(u.avatar_url || '');
      setLinks(Array.isArray(u.links) ? u.links : []);
    })();
  }, []);

  const handleUsernameChange = (val) => {
    const clean = sanitizeUsername(val);
    setUsername(clean);
    setErrors(e => ({ ...e, username: null }));
    if (usernameTimer.current) clearTimeout(usernameTimer.current);
    if (clean === originalUsername) { setUsernameStatus('idle'); return; }
    if (validateUsername(clean)) { setUsernameStatus('idle'); return; }
    setUsernameStatus('checking');
    usernameTimer.current = setTimeout(async () => {
      try {
        const { data } = await checkUsername(clean);
        setUsernameStatus(data.available ? 'available' : 'taken');
        if (!data.available) setErrors(e => ({ ...e, username: 'Username already taken' }));
      } catch { setUsernameStatus('idle'); }
    }, 500);
  };

  const pickAvatar = async () => {
    let ImagePicker;
    try {
      ImagePicker = require('expo-image-picker');
    } catch {
      Alert.alert('Not available', 'Image picker requires a native rebuild. Use a URL below instead.');
      return;
    }
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow photo access to change your profile picture.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
      base64: true,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setUploadingAvatar(true);
    try {
      const { data } = await uploadAvatar(asset.base64);
      setAvatar(data.avatarUrl);
      const stored = JSON.parse(await AsyncStorage.getItem('user') || '{}');
      await AsyncStorage.setItem('user', JSON.stringify({ ...stored, avatar_url: data.avatarUrl }));
    } catch {
      Alert.alert('Upload failed', 'Could not upload photo. Try again.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const addLink = () => {
    if (links.length >= 5) return;
    setLinks(l => [...l, { label: 'Website', url: '' }]);
  };

  const removeLink = (i) => setLinks(l => l.filter((_, idx) => idx !== i));

  const updateLink = (i, field, val) => {
    setLinks(l => l.map((item, idx) => idx === i ? { ...item, [field]: val } : item));
  };

  const handleSave = async () => {
    const e = {};
    const unameErr = validateUsername(username);
    if (unameErr) e.username = unameErr;
    else if (usernameStatus === 'taken') e.username = 'Username already taken';
    if (Object.keys(e).length) { setErrors(e); return; }

    const validLinks = links.filter(l => l.url.trim());
    setLoading(true);
    try {
      const payload = {
        fullName: fullName.trim(),
        username: username.trim(),
        bio: bio.trim(),
        links: validLinks,
      };
      await updateProfile(payload);
      const stored = JSON.parse(await AsyncStorage.getItem('user') || '{}');
      await AsyncStorage.setItem('user', JSON.stringify({
        ...stored,
        username: payload.username,
        full_name: payload.fullName,
        bio: payload.bio,
        links: validLinks,
        ...(avatar ? { avatar_url: avatar } : {}),
      }));
      navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs');
    } catch (err) {
      setErrors({ submit: err.response?.data?.error || 'Failed to save' });
    } finally {
      setLoading(false);
    }
  };

  const avatarUri = avatar || `https://api.dicebear.com/7.x/thumbs/png?seed=${username}`;

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="light-content" />
      <Stars />

      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTabs')} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={22} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Edit Profile</Text>
        <TouchableOpacity style={s.saveBtn} onPress={handleSave} disabled={loading} activeOpacity={0.8}>
          {loading ? <ActivityIndicator color="#a78bfa" size="small" /> : <Text style={s.saveTxt}>Save</Text>}
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

        {/* Avatar */}
        <View style={s.avatarSection}>
          <TouchableOpacity style={s.avatarWrap} onPress={pickAvatar} activeOpacity={0.85}>
            <LinearGradient colors={['#7c3aed', '#ec4899']} style={s.avatarRing} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
              <FastImage source={{ uri: avatarUri }} style={s.avatarImg} contentFit="cover" />
            </LinearGradient>
            <View style={s.cameraBtn}>
              {uploadingAvatar
                ? <ActivityIndicator color="#fff" size="small" />
                : <Ionicons name="camera" size={16} color="#fff" />}
            </View>
          </TouchableOpacity>
          <Text style={s.changePhotoTxt}>Tap to change photo</Text>
        </View>

        {/* Name */}
        <View style={s.field}>
          <Text style={s.label}>NAME</Text>
          <View style={s.inputBox}>
            <Ionicons name="person-outline" size={16} color={colors.subtitle} style={s.pfx} />
            <TextInput
              style={s.input}
              value={fullName}
              onChangeText={setFullName}
              placeholder="Your display name"
              placeholderTextColor="rgba(255,255,255,0.22)"
              maxLength={60}
            />
          </View>
        </View>

        {/* Username */}
        <View style={s.field}>
          <Text style={s.label}>USERNAME</Text>
          <View style={[s.inputBox, errors.username && s.inputErr, usernameStatus === 'available' && s.inputOk]}>
            <Ionicons name="at-outline" size={16} color={colors.subtitle} style={s.pfx} />
            <TextInput
              style={s.input}
              value={username}
              onChangeText={handleUsernameChange}
              placeholder="your_username"
              placeholderTextColor="rgba(255,255,255,0.22)"
              autoCapitalize="none"
              maxLength={USERNAME_MAX}
            />
            {usernameStatus === 'checking' && <ActivityIndicator size="small" color={colors.subtitle} />}
            {usernameStatus === 'available' && <Ionicons name="checkmark-circle" size={18} color="#22c55e" />}
            {usernameStatus === 'taken' && <Ionicons name="close-circle" size={18} color="#f87171" />}
          </View>
          {errors.username
            ? <Text style={s.errTxt}>{errors.username}</Text>
            : <Text style={s.fieldHint}>{USERNAME_HINT}</Text>}
        </View>

        {/* Bio */}
        <View style={s.field}>
          <View style={s.labelRow}>
            <Text style={s.label}>BIO</Text>
            <Text style={s.charCount}>{bio.length}/150</Text>
          </View>
          <View style={[s.inputBox, s.bioBox]}>
            <TextInput
              style={[s.input, s.bioInput]}
              value={bio}
              onChangeText={t => setBio(t.slice(0, 150))}
              placeholder="Write something about yourself..."
              placeholderTextColor="rgba(255,255,255,0.22)"
              multiline
              maxLength={150}
              textAlignVertical="top"
            />
          </View>
        </View>

        {/* Links */}
        <View style={s.field}>
          <View style={s.labelRow}>
            <Text style={s.label}>LINKS</Text>
            {links.length < 5 && (
              <TouchableOpacity onPress={addLink} style={s.addLinkBtn} activeOpacity={0.7}>
                <Ionicons name="add-circle" size={18} color="#8b5cf6" />
                <Text style={s.addLinkTxt}>Add link</Text>
              </TouchableOpacity>
            )}
          </View>

          {links.length === 0 && (
            <TouchableOpacity style={s.emptyLinks} onPress={addLink} activeOpacity={0.7}>
              <Ionicons name="link-outline" size={22} color="rgba(139,92,246,0.4)" />
              <Text style={s.emptyLinksTxt}>Add your social links</Text>
            </TouchableOpacity>
          )}

          {links.map((link, i) => {
            const iconKey = link.label.toLowerCase();
            const iconName = LINK_ICONS[iconKey] || 'link-outline';
            return (
              <View key={i} style={s.linkRow}>
                {/* Label picker */}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.labelScroll} contentContainerStyle={s.labelScrollContent}>
                  {LINK_LABELS.map(lbl => (
                    <TouchableOpacity
                      key={lbl}
                      style={[s.labelChip, link.label === lbl && s.labelChipActive]}
                      onPress={() => updateLink(i, 'label', lbl)}
                      activeOpacity={0.7}
                    >
                      <Text style={[s.labelChipTxt, link.label === lbl && s.labelChipTxtActive]}>{lbl}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                {/* URL input */}
                <View style={s.linkInputRow}>
                  <Ionicons name={iconName} size={16} color="#8b5cf6" style={s.pfx} />
                  <TextInput
                    style={[s.input, { flex: 1 }]}
                    value={link.url}
                    onChangeText={v => updateLink(i, 'url', v)}
                    placeholder={`${link.label} URL`}
                    placeholderTextColor="rgba(255,255,255,0.22)"
                    autoCapitalize="none"
                    keyboardType="url"
                  />
                  <TouchableOpacity onPress={() => removeLink(i)} style={s.removeLink} activeOpacity={0.7}>
                    <Ionicons name="close-circle" size={18} color="#6b6b8a" />
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
        </View>

        {errors.submit ? <Text style={s.submitErr}>{errors.submit}</Text> : null}

        <View style={{ height: 40 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0 },

  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(139,92,246,0.12)' },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#fff', fontSize: fontSize.lg, fontWeight: '900' },
  saveBtn: { paddingHorizontal: 18, paddingVertical: 8, backgroundColor: '#7c3aed', borderRadius: 20 },
  saveTxt: { color: '#fff', fontSize: fontSize.sm, fontWeight: '800' },

  scroll: { paddingHorizontal: 20, paddingTop: 8 },

  avatarSection: { alignItems: 'center', paddingVertical: 24 },
  avatarWrap: { position: 'relative' },
  avatarRing: { width: 96, height: 96, borderRadius: 48, padding: 3 },
  avatarImg: { width: '100%', height: '100%', borderRadius: 44 },
  cameraBtn: { position: 'absolute', bottom: 2, right: 2, width: 28, height: 28, borderRadius: 14, backgroundColor: '#7c3aed', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.background },
  changePhotoTxt: { color: '#8b5cf6', fontSize: fontSize.sm, fontWeight: '600', marginTop: 10 },

  field: { marginBottom: 20 },
  label: { color: 'rgba(255,255,255,0.45)', fontSize: 10, fontWeight: '700', letterSpacing: 1.2, marginBottom: 8 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  charCount: { color: 'rgba(255,255,255,0.3)', fontSize: 11 },

  inputBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: 14, paddingHorizontal: 14, minHeight: 50 },
  inputErr: { borderColor: '#f87171' },
  inputOk: { borderColor: '#22c55e' },
  bioBox: { alignItems: 'flex-start', paddingVertical: 12 },
  bioInput: { minHeight: 80 },
  input: { flex: 1, color: '#fff', fontSize: 15 },
  pfx: { marginRight: 10 },
  errTxt: { color: '#f87171', fontSize: 11, marginTop: 5 },
  fieldHint: { color: 'rgba(255,255,255,0.35)', fontSize: 10.5, marginTop: 5, lineHeight: 15 },
  submitErr: { color: '#f87171', fontSize: 13, textAlign: 'center', marginBottom: 16 },

  addLinkBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  addLinkTxt: { color: '#8b5cf6', fontSize: fontSize.sm, fontWeight: '700' },
  emptyLinks: { borderWidth: 1.5, borderColor: 'rgba(139,92,246,0.2)', borderStyle: 'dashed', borderRadius: 14, paddingVertical: 20, alignItems: 'center', gap: 8 },
  emptyLinksTxt: { color: 'rgba(139,92,246,0.5)', fontSize: fontSize.sm },

  linkRow: { backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', marginBottom: 10, overflow: 'hidden' },
  labelScroll: { borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  labelScrollContent: { flexDirection: 'row', paddingHorizontal: 10, paddingVertical: 8, gap: 6 },
  labelChip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  labelChipActive: { backgroundColor: 'rgba(139,92,246,0.25)', borderColor: '#8b5cf6' },
  labelChipTxt: { color: 'rgba(255,255,255,0.4)', fontSize: 12, fontWeight: '600' },
  labelChipTxtActive: { color: '#a78bfa', fontWeight: '700' },
  linkInputRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12 },
  removeLink: { padding: 4 },
});
