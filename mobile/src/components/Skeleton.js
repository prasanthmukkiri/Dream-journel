import React, { useEffect, useRef } from 'react';
import { Animated, View, StyleSheet, Easing } from 'react-native';

// Base shimmer block — a softly pulsing placeholder.
export function Skeleton({ width = '100%', height = 14, radius = 8, style }) {
  const op = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(op, { toValue: 0.9, duration: 750, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(op, { toValue: 0.35, duration: 750, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [op]);
  return <Animated.View style={[{ width, height, borderRadius: radius, backgroundColor: 'rgba(255,255,255,0.08)', opacity: op }, style]} />;
}

const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));

// Profile "Dream Journal" loading state — mirrors JournalCard.
export function JournalSkeleton({ count = 4 }) {
  return (
    <View style={{ paddingHorizontal: 14 }}>
      {repeat(count, (i) => (
        <View key={i} style={s.jCard}>
          <Skeleton width={88} height={88} radius={12} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Skeleton width={70} height={12} radius={6} />
            <Skeleton width={'85%'} height={16} radius={6} style={{ marginTop: 10 }} />
            <Skeleton width={'95%'} height={11} radius={6} style={{ marginTop: 8 }} />
            <Skeleton width={'45%'} height={11} radius={6} style={{ marginTop: 6 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

// Reddit feed loading state — mirrors PostCard.
export function FeedSkeleton({ count = 4 }) {
  return (
    <View style={{ paddingTop: 8 }}>
      {repeat(count, (i) => (
        <View key={i} style={s.fCard}>
          <View style={{ alignItems: 'center', marginRight: 12 }}>
            <Skeleton width={22} height={22} radius={11} />
            <Skeleton width={18} height={12} radius={4} style={{ marginTop: 8 }} />
            <Skeleton width={22} height={22} radius={11} style={{ marginTop: 8 }} />
          </View>
          <View style={{ flex: 1 }}>
            <Skeleton width={'55%'} height={11} radius={6} />
            <Skeleton width={'90%'} height={17} radius={6} style={{ marginTop: 10 }} />
            <Skeleton width={'100%'} height={150} radius={12} style={{ marginTop: 12 }} />
            <Skeleton width={'40%'} height={12} radius={6} style={{ marginTop: 12 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

// Notifications loading state.
export function NotifSkeleton({ count = 6 }) {
  return (
    <View style={{ paddingTop: 92 }}>
      {repeat(count, (i) => (
        <View key={i} style={s.nRow}>
          <Skeleton width={46} height={46} radius={23} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Skeleton width={'80%'} height={13} radius={6} />
            <Skeleton width={60} height={10} radius={5} style={{ marginTop: 8 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

// Messages conversation-list loading state — mirrors ConvRow.
export function ConvSkeleton({ count = 6 }) {
  return (
    <View>
      {repeat(count, (i) => (
        <View key={i} style={s.cRow}>
          <Skeleton width={54} height={54} radius={27} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Skeleton width={'45%'} height={14} radius={6} />
            <Skeleton width={'75%'} height={11} radius={5} style={{ marginTop: 9 }} />
          </View>
          <Skeleton width={30} height={10} radius={5} />
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  jCard: { flexDirection: 'row', backgroundColor: '#171130', borderRadius: 16, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)' },
  fCard: { flexDirection: 'row', backgroundColor: '#150f29', borderRadius: 16, padding: 14, marginHorizontal: 12, marginBottom: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)' },
  nRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  cRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
});
