import React, { useEffect } from 'react';
import { View, StyleSheet, Dimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withDelay,
  withSequence,
  Easing,
} from 'react-native-reanimated';

const { width, height } = Dimensions.get('window');

const STAR_COUNT = 26;
const STAR_COLORS = ['#ffffff', '#c4b5fd', '#e879f9', '#67e8f9', '#ffffff', '#ffffff', '#ddd6fe'];

const stars = Array.from({ length: STAR_COUNT }, (_, i) => {
  const size = Math.random() * 2.6 + 0.7;
  return {
    id: i,
    x: Math.random() * width,
    y: Math.random() * height,
    size,
    bright: size > 2.4,
    delay: Math.random() * 3200,
    duration: Math.random() * 2000 + 2400,
    color: STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)],
  };
});

const Star = React.memo(({ x, y, size, delay, duration, color, bright }) => {
  const opacity = useSharedValue(0.15);

  useEffect(() => {
    opacity.value = withDelay(
      delay,
      withRepeat(
        withTiming(bright ? 1 : 0.85, { duration, easing: Easing.inOut(Easing.sin) }),
        -1,
        true
      )
    );
  }, []);

  const animStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      style={[
        styles.star,
        animStyle,
        {
          left: x,
          top: y,
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        },
        bright && {
          shadowColor: color,
          shadowOpacity: 0.9,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 0 },
          elevation: 4,
        },
      ]}
    />
  );
});

// A single slow shooting star that streaks across now and then.
const ShootingStar = React.memo(({ startDelay }) => {
  const t = useSharedValue(0);

  useEffect(() => {
    t.value = withDelay(
      startDelay,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 1400, easing: Easing.in(Easing.quad) }),
          withTiming(1, { duration: 7000 }) // long pause before repeating
        ),
        -1,
        false
      )
    );
  }, []);

  const animStyle = useAnimatedStyle(() => ({
    opacity: t.value < 0.05 || t.value > 0.95 ? 0 : 0.9,
    transform: [
      { translateX: t.value * width * 0.9 },
      { translateY: t.value * height * 0.35 },
    ],
  }));

  return (
    <Animated.View style={[styles.shootWrap, animStyle]} pointerEvents="none">
      <LinearGradient
        colors={['rgba(255,255,255,0)', 'rgba(196,181,253,0.9)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.shootTrail}
      />
    </Animated.View>
  );
});

const Stars = () => (
  <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
    {/* Ambient edge glows — soft colour washes bleeding in from the edges,
        mirroring the website's radial-gradient background. Full-screen
        gradients (no circular clipping) so there are no hard "orb" shapes. */}
    <LinearGradient
      colors={['rgba(124,58,237,0.20)', 'rgba(124,58,237,0.05)', 'transparent']}
      locations={[0, 0.3, 0.62]}
      start={{ x: 0.12, y: -0.05 }}
      end={{ x: 0.82, y: 0.72 }}
      style={StyleSheet.absoluteFill}
    />
    <LinearGradient
      colors={['rgba(217,70,239,0.14)', 'transparent']}
      locations={[0, 0.55]}
      start={{ x: 1, y: 0.12 }}
      end={{ x: 0.28, y: 0.78 }}
      style={StyleSheet.absoluteFill}
    />
    <LinearGradient
      colors={['transparent', 'rgba(34,211,238,0.11)']}
      locations={[0.5, 1]}
      start={{ x: 0.5, y: 0.5 }}
      end={{ x: 0.55, y: 1 }}
      style={StyleSheet.absoluteFill}
    />

    {stars.map((s) => (
      <Star key={s.id} {...s} />
    ))}
    <ShootingStar startDelay={3000} />
  </View>
);

const styles = StyleSheet.create({
  star: {
    position: 'absolute',
  },
  shootWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 90,
    height: 2,
  },
  shootTrail: {
    width: '100%',
    height: 2,
    borderRadius: 2,
  },
});

export default React.memo(Stars);
