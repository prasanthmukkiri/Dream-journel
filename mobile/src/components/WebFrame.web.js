// Web only: Hallune is a portrait, phone-first app. To match the real app exactly,
// we ALWAYS render it at phone width and center it — never stretched. On a
// phone-sized browser it fills the screen; on anything wider it sits in a
// centered device column over a cosmic backdrop.
import React from 'react';
import { View, StyleSheet, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

const APP_W = 412;       // phone-width column — matches the real app
const APP_MAX_H = 900;   // tall-phone height cap

export default function WebFrame({ children }) {
  const { width, height } = useWindowDimensions();

  // Phone-sized browser → fill the screen, exactly like the native app.
  if (width <= APP_W + 8) {
    return <View style={styles.fullBleed}>{children}</View>;
  }

  // Wider window → phone-width app, centered on a cosmic backdrop (never stretched).
  const frameH = Math.min(height - 24, APP_MAX_H);
  return (
    <View style={styles.stage}>
      <LinearGradient
        colors={['#0a0015', '#160a33', '#0a0015']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.center}>
        <View style={[styles.device, { width: APP_W, height: frameH }]}>
          {children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fullBleed: { flex: 1, backgroundColor: '#08070e', overflow: 'hidden' },
  stage: { flex: 1, backgroundColor: '#0a0015' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  device: {
    borderRadius: 40,
    overflow: 'hidden',
    backgroundColor: '#08070e',
    borderWidth: 1,
    borderColor: 'rgba(168,85,247,0.28)',
    shadowColor: '#7c3aed',
    shadowOpacity: 0.5,
    shadowRadius: 60,
    shadowOffset: { width: 0, height: 20 },
  },
});
