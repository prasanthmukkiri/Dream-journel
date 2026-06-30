import React, { useEffect } from 'react';
import { View, Text, StyleSheet, Dimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withRepeat,
  withSequence,
  withDelay,
  Easing,
} from 'react-native-reanimated';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Stars from '../components/Stars';
import { getToken } from '../utils/tokenStore';
import { colors } from '../utils/theme';

const { width } = Dimensions.get('window');
const RING = width * 0.72;

export default function SplashScreen({ navigation }) {
  const logoOpacity = useSharedValue(0);
  const logoScale = useSharedValue(0.82);
  const taglineOpacity = useSharedValue(0);
  const glowOuter = useSharedValue(0.25);
  const glowInner = useSharedValue(0.4);
  const ringSpin = useSharedValue(0);
  const ringScale = useSharedValue(0.9);

  useEffect(() => {
    logoOpacity.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) });
    logoScale.value = withTiming(1, { duration: 1100, easing: Easing.out(Easing.back(1.4)) });
    taglineOpacity.value = withDelay(500, withTiming(1, { duration: 800 }));

    glowOuter.value = withRepeat(
      withSequence(
        withTiming(0.7, { duration: 1600, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.25, { duration: 1600, easing: Easing.inOut(Easing.sin) })
      ), -1, false);
    glowInner.value = withRepeat(
      withSequence(
        withTiming(0.85, { duration: 1300 }),
        withTiming(0.4, { duration: 1300 })
      ), -1, false);

    ringSpin.value = withRepeat(withTiming(1, { duration: 18000, easing: Easing.linear }), -1, false);
    ringScale.value = withRepeat(
      withSequence(
        withTiming(1.04, { duration: 2000, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.9, { duration: 2000, easing: Easing.inOut(Easing.sin) })
      ), -1, false);

    // Route based on the stored session: admins → admin console, users → app, else → login.
    const timer = setTimeout(async () => {
      try {
        const token = await getToken();
        const raw = await AsyncStorage.getItem('user');
        const u = raw ? JSON.parse(raw) : null;
        if (token && u && u.admin) { navigation.replace(u.role === 'manager' ? 'ManagementHome' : 'AdminHome', { admin: u }); return; }
        if (token && u) { navigation.replace('MainTabs'); return; }
      } catch (_) {}
      navigation.replace('Login');
    }, 1600);
    return () => clearTimeout(timer);
  }, []);

  const logoStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [{ scale: logoScale.value }],
  }));
  const taglineStyle = useAnimatedStyle(() => ({ opacity: taglineOpacity.value }));
  const glowOuterStyle = useAnimatedStyle(() => ({ opacity: glowOuter.value }));
  const glowInnerStyle = useAnimatedStyle(() => ({ opacity: glowInner.value }));
  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${ringSpin.value * 360}deg` }, { scale: ringScale.value }],
  }));

  return (
    <View style={styles.container}>
      <Stars />

      {/* Layered aurora glow */}
      <Animated.View style={[styles.glowOuter, glowOuterStyle]}>
        <LinearGradient
          colors={['rgba(124,58,237,0.55)', 'rgba(217,70,239,0.2)', 'transparent']}
          style={StyleSheet.absoluteFill}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
        />
      </Animated.View>
      <Animated.View style={[styles.glowInner, glowInnerStyle]} />

      {/* Slow rotating accent ring */}
      <Animated.View style={[styles.ring, ringStyle]}>
        <LinearGradient
          colors={['#7c3aed', 'transparent', '#ec4899', 'transparent', '#22d3ee']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.ringGrad}
        >
          <View style={styles.ringMask} />
        </LinearGradient>
      </Animated.View>

      {/* Wordmark */}
      <Animated.View style={[styles.logoContainer, logoStyle]}>
        <Text style={styles.logo}>ECHO</Text>
        <View style={styles.underline}>
          <LinearGradient
            colors={['transparent', '#a855f7', '#ec4899', 'transparent']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.underlineGrad}
          />
        </View>
        <Animated.Text style={[styles.tagline, taglineStyle]}>DREAM · SHARE · CONNECT</Animated.Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glowOuter: {
    position: 'absolute',
    width: width * 1.1,
    height: width * 1.1,
    borderRadius: width * 0.55,
    overflow: 'hidden',
  },
  glowInner: {
    position: 'absolute',
    width: width * 0.5,
    height: width * 0.5,
    borderRadius: width * 0.25,
    backgroundColor: colors.glow,
  },
  ring: {
    position: 'absolute',
    width: RING,
    height: RING,
    borderRadius: RING / 2,
  },
  ringGrad: {
    flex: 1,
    borderRadius: RING / 2,
    padding: 1.5,
  },
  ringMask: {
    flex: 1,
    borderRadius: RING / 2,
    backgroundColor: colors.background,
  },
  logoContainer: {
    alignItems: 'center',
  },
  logo: {
    fontSize: 66,
    fontWeight: '900',
    color: colors.text,
    letterSpacing: 14,
    textShadowColor: colors.glow,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 24,
    paddingLeft: 14, // optical centering for the tracked letters
  },
  underline: {
    width: 150,
    height: 2,
    marginTop: 6,
    marginBottom: 14,
  },
  underlineGrad: {
    flex: 1,
    borderRadius: 2,
  },
  tagline: {
    fontSize: 12,
    color: colors.accent,
    letterSpacing: 5,
    fontWeight: '700',
  },
});
