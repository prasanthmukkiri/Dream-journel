import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity, ActivityIndicator,
  ScrollView, KeyboardAvoidingView, Platform, StatusBar, Alert, Switch,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createPost, getAiStatus } from '../services/api';
import { colors } from '../utils/theme';
import haptics from '../utils/haptics';

export default function CreatePostScreen({ navigation, route }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState(route.params?.body || '');
  const [withImage, setWithImage] = useState(false);
  const [withVideo, setWithVideo] = useState(false);
  const [visibility, setVisibility] = useState('public'); // 'public' | 'anonymous' | 'private'
  const [onMap, setOnMap] = useState(true); // pin on the Dream Map (public + named only)
  const isPublic = visibility !== 'private';
  const anonymous = visibility === 'anonymous';
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState(null);
  const [ai, setAi] = useState(null); // { image:{cost,freeRemaining}, video:{cost} }
  const fromVoice = route.params?.fromVoice;

  useEffect(() => { AsyncStorage.getItem('user').then((r) => r && setMe(JSON.parse(r))); }, []);
  useEffect(() => { getAiStatus().then((r) => setAi(r.data)).catch(() => {}); }, []);
  const canPost = title.trim().length > 0 && !busy;

  // Either / or: pick Image, OR Video, OR neither. Tapping one clears the other.
  const toggleImage = () => { haptics.select(); setWithVideo(false); setWithImage((v) => !v); };
  const toggleVideo = () => { haptics.select(); setWithImage(false); setWithVideo((v) => !v); };

  const imgFree = (ai?.image?.freeRemaining ?? 0) > 0;
  const imgCost = ai?.image?.cost ?? 10;
  const vidCost = ai?.video?.cost ?? 30;
  // What this generation will actually cost in coins (0 = covered by free quota)
  const aiCost = withVideo ? vidCost : withImage ? (imgFree ? 0 : imgCost) : 0;

  const doSubmit = async () => {
    haptics.medium();
    setBusy(true);
    try {
      // Dream Map pin — opt-in toggle, permission-aware, never blocks posting.
      // Only public + named dreams can be pinned; server drops location otherwise.
      let loc = null;
      if (visibility === 'public' && onMap) {
        try { loc = await require('../utils/location').getLocation(); } catch (_) {}
      }
      const { data } = await createPost({ title: title.trim(), body: body.trim(), withImage, withVideo, isPublic, anonymous, lat: loc?.lat ?? null, lng: loc?.lng ?? null });
      // Land on the home feed, refresh it, and pin this new post to the top for
      // this session (the Feed screen handles the newPost param).
      navigation.navigate('MainTabs', { screen: 'Feed', params: { newPost: data.post } });
    } catch (e) {
      setBusy(false);
      if (e.response?.status === 402) {
        Alert.alert('Not enough coins', `You need ${e.response.data?.needed ?? ''} coins to generate this AI ${withVideo ? 'video' : 'image'}.`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Get coins', onPress: () => navigation.navigate('CoinStore') },
        ]);
      } else {
        Alert.alert(isPublic ? 'Could not post' : 'Could not save', e.response?.data?.error || 'Please try again.');
      }
    }
  };

  const submit = () => {
    if (!title.trim()) { Alert.alert('Add a title', 'Give your dream a title.'); return; }
    // Only confirm when it actually costs coins; free-quota generations just proceed.
    if ((withImage || withVideo) && aiCost > 0) {
      Alert.alert('Use coins?', `Generating an AI ${withVideo ? 'video' : 'image'} will use ${aiCost} coins.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: `Use ${aiCost} coins`, onPress: doSubmit },
      ]);
    } else {
      doSubmit();
    }
  };

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" />
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.iconBtn}><Ionicons name="close" size={24} color="#fff" /></TouchableOpacity>
        <Text style={s.headerTitle}>Create post</Text>
        <TouchableOpacity style={[s.postBtn, !canPost && { opacity: 0.45 }]} onPress={submit} disabled={!canPost}>
          <LinearGradient colors={isPublic ? ['#7c3aed', '#ec4899'] : ['#3a3450', '#2a2342']} style={s.postGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
            {busy ? <ActivityIndicator size="small" color="#fff" /> : <Text style={s.postTxt}>{isPublic ? 'Post' : 'Save'}</Text>}
          </LinearGradient>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {/* Author + community */}
          <View style={s.authorRow}>
            <View style={s.avatar}><Text style={s.avatarTxt}>{(me?.username || '?')[0].toUpperCase()}</Text></View>
            <View style={{ flex: 1 }}>
              <View style={s.communityChip}>
                <Ionicons name="planet" size={13} color={colors.accent} />
                <Text style={s.communityTxt}>d/Dreams</Text>
                <Ionicons name="chevron-down" size={12} color={colors.subtitle} />
              </View>
              <Text style={s.posting}>Posting as u/{me?.username || 'you'}</Text>
            </View>
          </View>

          {/* Title */}
          <View style={s.titleWrap}>
            <TextInput
              style={s.titleInput} placeholder="An interesting title…" placeholderTextColor={colors.muted}
              value={title} onChangeText={setTitle} maxLength={100} multiline
            />
            <Text style={s.counter}>{title.length}/100</Text>
          </View>

          <View style={s.divider} />

          {fromVoice ? (
            <View style={s.voiceNote}><Ionicons name="mic" size={12} color={colors.cyan} /><Text style={s.voiceNoteTxt}>Transcribed from your voice — edit freely</Text></View>
          ) : null}

          {/* Body */}
          <TextInput
            style={s.bodyInput} placeholder="Share more about your dream… (optional)" placeholderTextColor={colors.muted}
            value={body} onChangeText={setBody} maxLength={5000} multiline textAlignVertical="top"
          />

          {/* Add AI visuals — image and/or video, user's choice */}
          <Text style={s.sectionLabel}>ADD AI VISUALS (OPTIONAL)</Text>
          <View style={s.aiRow}>
            <TouchableOpacity style={[s.aiCard, withImage && s.aiCardOn]} onPress={toggleImage} activeOpacity={0.9}>
              <LinearGradient colors={withImage ? ['#a855f7', '#ec4899'] : ['#2a2342', '#221b38']} style={s.aiIcon} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
                <Ionicons name="image" size={20} color="#fff" />
              </LinearGradient>
              <Text style={[s.aiTitle, withImage && { color: '#fff' }]}>AI Image</Text>
              <Text style={s.aiSub}>{imgFree ? `🆓 Free · ${ai.image.freeRemaining} left today` : `🪙 ${imgCost} coins`}</Text>
              <Ionicons name={withImage ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={withImage ? '#a855f7' : colors.muted} style={s.aiCheck} />
            </TouchableOpacity>

            <TouchableOpacity style={[s.aiCard, withVideo && s.aiCardOnCyan]} onPress={toggleVideo} activeOpacity={0.9}>
              <LinearGradient colors={withVideo ? ['#06b6d4', '#7c3aed'] : ['#2a2342', '#221b38']} style={s.aiIcon} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
                <Ionicons name="videocam" size={20} color="#fff" />
              </LinearGradient>
              <Text style={[s.aiTitle, withVideo && { color: '#fff' }]}>AI Video</Text>
              <Text style={s.aiSub}>{`🪙 ${vidCost} coins`}</Text>
              <Ionicons name={withVideo ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={withVideo ? '#22d3ee' : colors.muted} style={s.aiCheck} />
            </TouchableOpacity>
          </View>
          {(withImage || withVideo) && (
            <Text style={s.previewNote}>
              {withVideo ? 'An AI video' : 'An AI image'} will be generated from your dream — it appears on your post once ready.
            </Text>
          )}

          {/* Visibility — public (named), anonymous (public, name hidden), or private */}
          <Text style={s.sectionLabel}>WHO CAN SEE THIS</Text>
          <View style={s.visCol}>
            {[
              { key: 'public',    icon: 'earth',        accent: '#a855f7', title: 'Post publicly',     sub: 'Shared to d/Dreams with your name' },
              { key: 'anonymous', icon: 'glasses',      accent: '#22d3ee', title: 'Post anonymously',  sub: 'Public, but nobody sees it’s you' },
              { key: 'private',   icon: 'lock-closed',  accent: '#f59e0b', title: 'Save to profile',   sub: 'Private — only you' },
            ].map((o) => {
              const on = visibility === o.key;
              return (
                <TouchableOpacity key={o.key} style={[s.visOptRow, on && { borderColor: o.accent, backgroundColor: 'rgba(255,255,255,0.05)' }]}
                  onPress={() => { haptics.select(); setVisibility(o.key); }} activeOpacity={0.85}>
                  <Ionicons name={o.icon} size={20} color={on ? o.accent : colors.subtitle} />
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={[s.visTitle, on && { color: '#fff' }]}>{o.title}</Text>
                    <Text style={s.visSub}>{o.sub}</Text>
                  </View>
                  <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={on ? o.accent : colors.muted} />
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Dream Map pin — only for public + named dreams (matches web) */}
          {visibility === 'public' ? (
            <View style={s.mapRow}>
              <Ionicons name="location" size={20} color={onMap ? '#34d399' : colors.subtitle} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={[s.visTitle, onMap && { color: '#fff' }]}>Pin on the Dream Map</Text>
                <Text style={s.visSub}>A colorful dot at your location — matches connect with lightning</Text>
              </View>
              <Switch
                value={onMap}
                onValueChange={(v) => { haptics.select(); setOnMap(v); }}
                trackColor={{ false: '#333', true: '#34d399' }} thumbColor="#fff" ios_backgroundColor="#333"
              />
            </View>
          ) : null}

          <View style={{ height: 30 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 44 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  iconBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#fff', fontSize: 16, fontWeight: '800' },
  postBtn: { borderRadius: 50, overflow: 'hidden' },
  postGrad: { paddingHorizontal: 22, paddingVertical: 9, alignItems: 'center', justifyContent: 'center', minWidth: 66 },
  postTxt: { color: '#fff', fontWeight: '800', fontSize: 14 },
  scroll: { padding: 16 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(139,92,246,0.3)', alignItems: 'center', justifyContent: 'center' },
  avatarTxt: { color: '#c4b5fd', fontSize: 18, fontWeight: '900' },
  communityChip: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 50, paddingHorizontal: 11, paddingVertical: 5 },
  communityTxt: { color: colors.accent, fontSize: 13, fontWeight: '800' },
  posting: { color: colors.subtitle, fontSize: 12, marginTop: 4, marginLeft: 2 },
  titleWrap: { },
  titleInput: { color: '#fff', fontSize: 21, fontWeight: '800', lineHeight: 28, minHeight: 34 },
  counter: { color: colors.muted, fontSize: 11, alignSelf: 'flex-end', marginTop: 4 },
  divider: { height: 1, backgroundColor: colors.hairline, marginVertical: 12 },
  bodyInput: { color: colors.text, fontSize: 15, lineHeight: 22, minHeight: 110 },
  mediaCard: { backgroundColor: colors.card, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: colors.border, marginTop: 20 },
  mediaCardOn: { borderColor: colors.borderBright, backgroundColor: 'rgba(139,92,246,0.08)' },
  mediaTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mediaLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  mediaIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  mediaTitle: { color: '#fff', fontSize: 15, fontWeight: '700' },
  mediaSub: { color: colors.subtitle, fontSize: 12, marginTop: 2 },
  preview: { marginTop: 14 },
  previewInner: { height: 130, borderRadius: 14, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 24, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed' },
  previewTxt: { color: colors.textDim, fontSize: 12, textAlign: 'center', lineHeight: 17 },
  aiTag: { position: 'absolute', top: 8, right: 8, flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(124,58,237,0.85)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  aiTagTxt: { color: '#fff', fontSize: 10, fontWeight: '900' },
  previewNote: { color: colors.muted, fontSize: 11, marginTop: 10, fontStyle: 'italic', lineHeight: 16 },
  sectionLabel: { color: colors.subtitle, fontSize: 11, fontWeight: '800', letterSpacing: 1, marginTop: 22, marginBottom: 10 },
  aiRow: { flexDirection: 'row', gap: 10 },
  aiCard: { flex: 1, backgroundColor: colors.card, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: colors.border },
  aiCardOn: { borderColor: colors.borderBright, backgroundColor: 'rgba(139,92,246,0.1)' },
  aiCardOnCyan: { borderColor: 'rgba(34,211,238,0.6)', backgroundColor: 'rgba(34,211,238,0.08)' },
  aiIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  aiTitle: { color: colors.textDim, fontSize: 15, fontWeight: '800', marginTop: 10 },
  aiSub: { color: colors.subtitle, fontSize: 11, marginTop: 2 },
  aiCheck: { position: 'absolute', top: 12, right: 12 },
  voiceNote: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(34,211,238,0.1)', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, alignSelf: 'flex-start', marginBottom: 10, borderWidth: 1, borderColor: 'rgba(34,211,238,0.25)' },
  voiceNoteTxt: { color: colors.cyan, fontSize: 11, fontWeight: '700' },
  visCol: { gap: 10 },
  visOptRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: colors.border },
  visTitle: { color: colors.textDim, fontSize: 14.5, fontWeight: '800' },
  visSub: { color: colors.subtitle, fontSize: 11.5, marginTop: 2 },
  mapRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: colors.border, marginTop: 12 },
});

