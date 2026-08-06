// ─────────────────────────────────────────────────────────────────────────
//  Signature motion — the mobile echo of the web "lux-rise" / "lux-float".
//  <Rise> gives an element a gentle fade + upward settle on mount; useFloat()
//  gives a hero element a slow ambient bob. Reanimated layout animations run on
//  the UI thread (CLAUDE.md §5/§6) and respect the OS "reduce motion" setting.
// ─────────────────────────────────────────────────────────────────────────
import React, { useEffect } from 'react';
import Animated, {
  FadeInDown, useSharedValue, useAnimatedStyle, withRepeat, withTiming, Easing,
} from 'react-native-reanimated';

// Fade up into place. `delay` staggers siblings (hero title, then subtitle, then card).
export default function Rise({ delay = 0, distance = 14, duration = 560, style, children, ...rest }) {
  return (
    <Animated.View
      entering={FadeInDown.duration(duration).delay(delay).withInitialValues({
        opacity: 0, transform: [{ translateY: distance }],
      })}
      style={style}
      {...rest}
    >
      {children}
    </Animated.View>
  );
}

// Ambient vertical drift for a single hero element (moon, orb, avatar glow).
export function useFloat(distance = 6, duration = 2400) {
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withRepeat(withTiming(-distance, { duration, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [distance, duration, y]);
  return useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
}
