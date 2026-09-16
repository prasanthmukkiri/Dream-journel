import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Alert,
  TextInput, KeyboardAvoidingView, Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import LoginGate from '../components/LoginGate';
import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system';
import Animated, {
  useSharedValue, useAnimatedStyle, withRepeat, withTiming,
  withSequence, Easing, cancelAnimation,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Stars from '../components/Stars';
import { transcribeDream } from '../services/api';
import { colors, spacing, fontSize, borderRadius } from '../utils/theme';
import haptics from '../utils/haptics';
import { getToken } from '../utils/tokenStore';

const LOADING_TEXTS = [
  'Understanding your dream…',
  'Finding hidden symbols…',
  'Painting your dream world…',
  'Weaving the vision…',
];

// ── Web (browser) audio recording helpers ──────────────────────────────────
// On the website there's no expo-av Recording; we use the MediaRecorder API.
const pickWebMime = () => {
  const prefs = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  if (typeof MediaRecorder === 'undefined') return '';
  for (const m of prefs) { try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (_) {} }
  return '';
};
const blobToBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onloadend = () => resolve(String(r.result).split(',')[1] || ''); // strip "data:...;base64,"
    r.onerror = reject;
    r.readAsDataURL(blob);
  });


export default function RecordDreamScreen({ navigation }) {
  const [authed, setAuthed] = useState(null);
  const [mode, setMode] = useState('voice'); // 'voice' | 'text'

  // Voice state
  const [recording, setRecording] = useState(null);
  const [isRecording, setIsRecording] = useState(false);
  const [duration, setDuration] = useState(0);

  // Text state
  const [dreamText, setDreamText] = useState('');

  // Shared state
  const [phase, setPhase] = useState('idle'); // idle | recording | processing
  const [loadingTextIndex, setLoadingTextIndex] = useState(0);
  const [error, setError] = useState('');

  const timerRef = useRef(null);
  const loadingTimerRef = useRef(null);
  const webRecRef = useRef(null); // browser MediaRecorder controller (web only)
  const recordingRef = useRef(null); // latest active Audio.Recording (for unmount teardown)

  useEffect(() => {
    const check = async () => {
      const token = await getToken();
      setAuthed(!!token);
    };
    check();
    const unsub = navigation.addListener('focus', check);
    return unsub;
  }, [navigation]);

  // Keep a ref in sync with the recording state so unmount can reach the latest one.
  useEffect(() => { recordingRef.current = recording; }, [recording]);

  useEffect(() => {
    return () => {
      clearInterval(timerRef.current);
      clearInterval(loadingTimerRef.current);
      // Release the mic if we unmount mid-recording (else it keeps recording in the
      // background — privacy issue + audio resource leak).
      const rec = recordingRef.current;
      if (rec) { rec.stopAndUnloadAsync().catch(() => {}); recordingRef.current = null; }
      try { webRecRef.current?.stop?.(); } catch (_) {} // stop browser MediaRecorder (web)
    };
  }, []);

  // ── Animation drivers ───────────────────────────────────────────────────────
  const level = useSharedValue(0);        // live mic loudness 0..1
  const idle = useSharedValue(0);         // gentle breathing when not recording
  const spin = useSharedValue(0);         // processing rotation
  const ringA = useSharedValue(0);        // expanding pulse ring
  const ringB = useSharedValue(0);

  useEffect(() => {
    idle.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 2200, easing: Easing.inOut(Easing.sin) })
      ), -1, false);
  }, []);

  const startPulse = () => {
    ringA.value = withRepeat(withTiming(1, { duration: 1700, easing: Easing.out(Easing.ease) }), -1, false);
    ringB.value = withRepeat(withSequence(withTiming(0, { duration: 850 }), withTiming(1, { duration: 1700, easing: Easing.out(Easing.ease) })), -1, false);
  };
  const stopPulse = () => {
    cancelAnimation(ringA); cancelAnimation(ringB);
    ringA.value = withTiming(0); ringB.value = withTiming(0);
    level.value = withTiming(0, { duration: 300 });
  };

  const startSpin = () => { spin.value = withRepeat(withTiming(1, { duration: 3000, easing: Easing.linear }), -1, false); };
  const stopSpin = () => { cancelAnimation(spin); spin.value = 0; };

  // Orb: scales with voice + idle breathing
  const orbStyle = useAnimatedStyle(() => {
    const breathe = 1 + idle.value * 0.04;
    const voice = 1 + level.value * 0.22;
    return { transform: [{ scale: breathe * voice }] };
  });
  const orbGlowStyle = useAnimatedStyle(() => ({
    opacity: 0.45 + level.value * 0.5 + idle.value * 0.1,
    transform: [{ scale: 1 + level.value * 0.35 }],
  }));
  const ringAStyle = useAnimatedStyle(() => ({
    opacity: (1 - ringA.value) * 0.5,
    transform: [{ scale: 0.9 + ringA.value * 1.4 }],
  }));
  const ringBStyle = useAnimatedStyle(() => ({
    opacity: (1 - ringB.value) * 0.4,
    transform: [{ scale: 0.9 + ringB.value * 1.7 }],
  }));
  const spinStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360}deg` }] }));

  // ── Web voice handlers (MediaRecorder) ─────────────────────────────────────
  const handleStartWeb = async () => {
    setError('');
    setPhase('recording');
    try {
      if (!navigator?.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('unsupported');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = pickWebMime();
      const mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      const ctrl = { mr, stream, chunks: [], audioCtx: null, raf: 0, mime: mr.mimeType || mime || 'audio/webm' };
      mr.ondataavailable = (e) => { if (e.data && e.data.size) ctrl.chunks.push(e.data); };
      mr.start();
      webRecRef.current = ctrl;

      // Live loudness → drives the orb, same as native metering.
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        ctrl.audioCtx = new AC();
        const src = ctrl.audioCtx.createMediaStreamSource(stream);
        const analyser = ctrl.audioCtx.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (webRecRef.current !== ctrl) return;
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
          level.value = Math.max(0, Math.min(1, Math.sqrt(sum / buf.length) * 2.4));
          ctrl.raf = requestAnimationFrame(tick);
        };
        ctrl.raf = requestAnimationFrame(tick);
      } catch (_) {}

      haptics.heavy();
      setIsRecording(true);
      setDuration(0);
      startPulse();
      timerRef.current = setInterval(() => setDuration(d => d + 1), 1000);
    } catch (e) {
      setPhase('idle');
      setIsRecording(false);
      haptics.error();
      setError('Could not access the microphone. Please allow mic access in your browser.');
    }
  };

  const handleStopWeb = async () => {
    const ctrl = webRecRef.current;
    if (!ctrl) {
      clearInterval(timerRef.current);
      stopPulse();
      setIsRecording(false);
      setPhase('idle');
      return;
    }
    haptics.success();
    clearInterval(timerRef.current);
    stopPulse();
    try {
      const blob = await new Promise((resolve) => {
        ctrl.mr.onstop = () => resolve(new Blob(ctrl.chunks, { type: ctrl.mime }));
        ctrl.mr.stop();
      });
      if (ctrl.raf) cancelAnimationFrame(ctrl.raf);
      try { ctrl.stream.getTracks().forEach(t => t.stop()); } catch (_) {}
      try { ctrl.audioCtx && ctrl.audioCtx.close(); } catch (_) {}
      webRecRef.current = null;

      setIsRecording(false);
      setPhase('processing');
      startSpin();
      startLoadingCycle();

      const base64 = await blobToBase64(blob);
      const mimeType = (ctrl.mime || 'audio/webm').split(';')[0];
      const { data } = await transcribeDream(base64, mimeType);
      goToCompose(data.transcript, true);
    } catch (_) {
      clearInterval(loadingTimerRef.current);
      stopSpin();
      haptics.error();
      setPhase('idle');
      setError('Could not transcribe. Please try again.');
    }
  };

  // ── Voice handlers ────────────────────────────────────────────────────────
  const handleStart = async () => {
    if (Platform.OS === 'web') return handleStartWeb();
    setError('');
    setPhase('recording');   // lock UI immediately so the mode toggle can't change mid-start
    try {
      const { status } = await Audio.requestPermissionsAsync();
      if (status !== 'granted') {
        setPhase('idle');
        haptics.error();
        Alert.alert('Microphone Access Required', 'Please allow microphone access in Settings to record your dream.');
        return;
      }
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      const rec = new Audio.Recording();
      await rec.prepareToRecordAsync({
        ...Audio.RecordingOptionsPresets.HIGH_QUALITY,
        isMeteringEnabled: true,
      });
      // Live loudness → drives the orb (set directly + low frequency to stay smooth)
      rec.setProgressUpdateInterval(160);
      rec.setOnRecordingStatusUpdate((s) => {
        if (!s.isRecording) return;
        const m = s.metering; // dBFS, roughly -60 (quiet) .. 0 (loud)
        if (typeof m === 'number') {
          level.value = Math.max(0, Math.min(1, (m + 55) / 55));
        }
      });
      await rec.startAsync();
      haptics.heavy();
      setRecording(rec);
      setIsRecording(true);
      setDuration(0);
      startPulse();
      timerRef.current = setInterval(() => setDuration(d => d + 1), 1000);
    } catch (e) {
      setPhase('idle');
      setIsRecording(false);
      haptics.error();
      setError('Could not start recording. Please try again.');
    }
  };

  const handleStop = async () => {
    if (Platform.OS === 'web') return handleStopWeb();
    if (!recording) {
      // Tapped during the brief start-up window — cancel cleanly so the user is never stuck.
      clearInterval(timerRef.current);
      stopPulse();
      setIsRecording(false);
      setPhase('idle');
      return;
    }
    haptics.success();
    clearInterval(timerRef.current);
    stopPulse();
    try {
      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();
      setRecording(null);
      setIsRecording(false);
      setPhase('processing');
      startSpin();
      startLoadingCycle();
      const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
      const { data } = await transcribeDream(base64); // voice → text only
      goToCompose(data.transcript, true);
    } catch (_) {
      clearInterval(loadingTimerRef.current);
      stopSpin();
      haptics.error();
      setPhase('idle');
      setError('Could not transcribe. Please try again.');
    }
  };

  // ── Text handler — go straight to compose (no forced AI) ───────────────────
  const handleSubmitText = () => {
    const trimmed = dreamText.trim();
    if (trimmed.length < 10) {
      setError('Please describe your dream in at least 10 characters.');
      return;
    }
    haptics.medium();
    setError('');
    goToCompose(trimmed, false);
  };

  // ── Shared helpers ────────────────────────────────────────────────────────
  const startLoadingCycle = () => {
    setLoadingTextIndex(0);
    loadingTimerRef.current = setInterval(() => {
      setLoadingTextIndex(i => (i + 1) % LOADING_TEXTS.length);
    }, 2500);
  };

  // Voice/text input is captured — hand off to the composer where the user
  // sets a title, optionally adds AI image/video, and chooses public/private.
  const goToCompose = (bodyText, fromVoice) => {
    clearInterval(loadingTimerRef.current);
    stopSpin();
    haptics.success();
    setPhase('idle');
    setDreamText('');
    navigation.navigate('CreatePost', { body: (bodyText || '').trim(), fromVoice });
  };

  const formatDuration = (secs) => {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const switchMode = (m) => {
    if (phase !== 'idle') return;
    haptics.select();
    setMode(m);
    setError('');
  };

  if (authed === null) return null;
  if (!authed) return (
    <LoginGate
      icon="mic-outline"
      title="Record Your Dream"
      description="Login to record and share your dreams with the world."
      onLogin={() => navigation.navigate('Login')}
    />
  );

  const isProcessing = phase === 'processing';
  const showVoiceOrb = mode === 'voice' || isProcessing || phase === 'recording';

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stars />

      {/* Ambient aurora wash behind the orb */}
      <LinearGradient
        colors={['rgba(124,58,237,0.16)', 'rgba(236,72,153,0.05)', 'transparent']}
        style={styles.auroraWash}
        start={{ x: 0.5, y: 0.25 }}
        end={{ x: 0.5, y: 0.85 }}
        pointerEvents="none"
      />

      {/* Only when there is somewhere to go back TO. Record is a root tab, so
          the arrow used to fall through to navigate('MainTabs') — which is
          where you already were. An arrow that does nothing is worse than no
          arrow; the tab bar is the way out. */}
      {navigation.canGoBack() && (
        <TouchableOpacity style={styles.backBtn} onPress={() => { haptics.light(); navigation.goBack(); }}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
      )}

      {/* Title */}
      <View style={styles.topText}>
        <Text style={styles.title}>
          {isProcessing
            ? LOADING_TEXTS[loadingTextIndex]
            : mode === 'voice'
            ? phase === 'recording' ? 'Listening to your dream…' : 'Speak your dream before it fades'
            : 'Write your dream before it fades'}
        </Text>
        {!isProcessing && phase === 'idle' && (
          <Text style={styles.subtitle}>
            {mode === 'voice' ? 'Close your eyes. Remember. Then speak.' : 'Describe what you saw, felt, and experienced.'}
          </Text>
        )}
        {phase === 'recording' && (
          <View style={styles.timerWrap}>
            <View style={styles.recDot} />
            <Text style={styles.timer}>{formatDuration(duration)}</Text>
          </View>
        )}
      </View>

      {/* Mode toggle — only when idle */}
      {phase === 'idle' && (
        <View style={styles.tabRow}>
          <TouchableOpacity style={[styles.tab, mode === 'voice' && styles.tabActive]} onPress={() => switchMode('voice')} activeOpacity={0.85}>
            <Ionicons name="mic" size={16} color={mode === 'voice' ? '#fff' : colors.subtitle} />
            <Text style={[styles.tabText, mode === 'voice' && styles.tabTextActive]}>Voice</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.tab, mode === 'text' && styles.tabActive]} onPress={() => switchMode('text')} activeOpacity={0.85}>
            <Ionicons name="create-outline" size={16} color={mode === 'text' ? '#fff' : colors.subtitle} />
            <Text style={[styles.tabText, mode === 'text' && styles.tabTextActive]}>Text</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ── Voice orb ── */}
      {showVoiceOrb && (
        <View style={styles.micArea}>
          {/* expanding pulse rings while recording */}
          {isRecording && <Animated.View style={[styles.pulseRing, ringAStyle]} pointerEvents="none" />}
          {isRecording && <Animated.View style={[styles.pulseRing, ringBStyle]} pointerEvents="none" />}

          {/* soft glow halo */}
          <Animated.View style={[styles.orbGlow, orbGlowStyle]} pointerEvents="none">
            <LinearGradient
              colors={['rgba(168,85,247,0.6)', 'rgba(236,72,153,0.15)', 'transparent']}
              style={StyleSheet.absoluteFill}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
            />
          </Animated.View>

          <Animated.View style={orbStyle}>
            <TouchableOpacity
              onPress={phase === 'recording' ? handleStop : phase === 'idle' ? handleStart : undefined}
              disabled={isProcessing}
              activeOpacity={0.9}
            >
              <LinearGradient
                colors={isProcessing ? ['#3b1d8a', '#1a1748'] : isRecording ? ['#ec4899', '#a855f7', '#7c3aed'] : ['#a855f7', '#7c3aed', '#ec4899']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.orb}
              >
                {/* rotating sheen while processing */}
                {isProcessing && (
                  <Animated.View style={[StyleSheet.absoluteFill, spinStyle]}>
                    <LinearGradient
                      colors={['transparent', 'rgba(255,255,255,0.18)', 'transparent']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={StyleSheet.absoluteFill}
                    />
                  </Animated.View>
                )}
                {isProcessing ? (
                  <View style={styles.processingDots}>
                    {[0, 1, 2].map(i => <ProcessingDot key={i} delay={i * 200} />)}
                  </View>
                ) : phase === 'recording' ? (
                  <View style={styles.stopSquare} />
                ) : (
                  <Ionicons name="mic" size={56} color="#fff" />
                )}
              </LinearGradient>
            </TouchableOpacity>
          </Animated.View>

          {phase === 'idle' && mode === 'voice' && (
            <Text style={styles.orbHint}>Tap to begin · up to 60s</Text>
          )}
          {phase === 'recording' && (
            <TouchableOpacity style={styles.stopHintPill} onPress={handleStop} activeOpacity={0.85}>
              <Ionicons name="stop" size={15} color="#fff" />
              <Text style={styles.stopHintTxt}>Tap to stop recording</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* ── Text UI ── */}
      {mode === 'text' && !isProcessing && phase !== 'recording' && (
        <View style={styles.textArea}>
          <LinearGradient
            colors={['rgba(139,92,246,0.4)', 'rgba(236,72,153,0.15)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.textBorder}
          >
            <TextInput
              style={styles.textInput}
              placeholder={"I was in a forest, the sky was purple…\nThere was a door that led to…"}
              placeholderTextColor="rgba(255,255,255,0.3)"
              multiline
              value={dreamText}
              onChangeText={setDreamText}
              maxLength={10000}
              textAlignVertical="top"
              selectionColor="#8b5cf6"
            />
          </LinearGradient>
          <View style={styles.textFooter}>
            <Text style={styles.charCount}>{dreamText.length}/10000</Text>
            <TouchableOpacity
              style={[styles.submitBtn, dreamText.trim().length < 10 && styles.submitBtnDisabled]}
              onPress={handleSubmitText}
              disabled={dreamText.trim().length < 10}
              activeOpacity={0.85}
            >
              <LinearGradient
                colors={dreamText.trim().length >= 10 ? ['#a855f7', '#ec4899'] : ['#2d1b69', '#2d1b69']}
                start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                style={styles.submitGradient}
              >
                <Text style={styles.submitTxt}>Continue</Text>
                <Ionicons name="arrow-forward" size={18} color="#fff" />
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Error */}
      {error ? (
        <View style={styles.errorContainer}>
          <Text style={styles.error}>{error}</Text>
          <TouchableOpacity onPress={() => { setPhase('idle'); setError(''); }}>
            <Text style={styles.retry}>Tap to retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const ProcessingDot = ({ delay }) => {
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withRepeat(withSequence(withTiming(-8, { duration: 300 }), withTiming(0, { duration: 300 })), -1);
  }, []);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[{ width: 9, height: 9, borderRadius: 5, backgroundColor: '#fff', marginHorizontal: 3 }, style]} />;
};

const ORB = 150;
const GLOW = 240;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, alignItems: 'center' },
  auroraWash: { position: 'absolute', top: '20%', left: 0, right: 0, height: '60%' },
  backBtn: { position: 'absolute', top: 55, left: spacing.lg, zIndex: 10, padding: spacing.sm },
  topText: { alignItems: 'center', marginTop: 100, paddingHorizontal: spacing.xl },
  title: { fontSize: fontSize.xl, fontWeight: '800', color: colors.text, textAlign: 'center', lineHeight: 30, letterSpacing: 0.2 },
  subtitle: { fontSize: fontSize.md, color: colors.subtitle, textAlign: 'center', marginTop: spacing.sm, lineHeight: 22 },

  timerWrap: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: spacing.lg },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#ec4899', shadowColor: '#ec4899', shadowOpacity: 0.9, shadowRadius: 6, elevation: 4 },
  timer: { fontSize: 46, fontWeight: '200', color: colors.text, letterSpacing: 4 },

  // Mode toggle
  tabRow: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: borderRadius.full, marginTop: 26, padding: 3, borderWidth: 1, borderColor: 'rgba(139,92,246,0.25)' },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 24, paddingVertical: 9, borderRadius: borderRadius.full },
  tabActive: { backgroundColor: '#7c3aed' },
  tabText: { color: colors.subtitle, fontSize: fontSize.sm, fontWeight: '700' },
  tabTextActive: { color: '#fff' },

  // Voice orb
  micArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  orbGlow: { position: 'absolute', width: GLOW, height: GLOW, borderRadius: GLOW / 2, overflow: 'hidden' },
  pulseRing: { position: 'absolute', width: ORB, height: ORB, borderRadius: ORB / 2, borderWidth: 2, borderColor: 'rgba(196,181,253,0.8)' },
  orb: {
    width: ORB, height: ORB, borderRadius: ORB / 2, alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 2, borderColor: 'rgba(196,181,253,0.55)',
    shadowColor: '#a855f7', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.8, shadowRadius: 18, elevation: 14,
  },
  processingDots: { flexDirection: 'row', alignItems: 'center' },
  stopSquare: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#fff' },
  orbHint: { color: colors.subtitle, fontSize: fontSize.sm, marginTop: 34, textAlign: 'center' },
  stopHintPill: {
    flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 30,
    backgroundColor: 'rgba(236,72,153,0.18)', borderWidth: 1, borderColor: 'rgba(236,72,153,0.5)',
    borderRadius: borderRadius.full, paddingHorizontal: 18, paddingVertical: 11,
  },
  stopHintTxt: { color: '#fff', fontSize: fontSize.sm, fontWeight: '800' },

  // Text
  textArea: { flex: 1, width: '100%', paddingHorizontal: spacing.lg, marginTop: 20 },
  textBorder: { borderRadius: 19, padding: 1.5, flex: 1, maxHeight: 340 },
  textInput: {
    flex: 1,
    backgroundColor: '#0c0a17',
    borderRadius: 18,
    color: colors.text,
    fontSize: fontSize.md,
    lineHeight: 24,
    padding: spacing.lg,
    minHeight: 200,
  },
  textFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, marginBottom: 24 },
  charCount: { color: colors.subtitle, fontSize: fontSize.xs },
  submitBtn: { borderRadius: borderRadius.full, overflow: 'hidden', shadowColor: '#a855f7', shadowOpacity: 0.5, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8 },
  submitBtnDisabled: { opacity: 0.5, shadowOpacity: 0 },
  submitGradient: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 26, paddingVertical: 14, borderRadius: borderRadius.full },
  submitTxt: { color: '#fff', fontSize: fontSize.md, fontWeight: '800' },

  // Error
  errorContainer: { alignItems: 'center', marginBottom: 40 },
  error: { color: colors.error, fontSize: fontSize.md, textAlign: 'center', marginBottom: spacing.sm },
  retry: { color: colors.accent, fontSize: fontSize.md },
});
