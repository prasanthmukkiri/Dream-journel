// Native themed replacement for the OS Alert dialog. Mounted once near the app
// root; triggered imperatively via setAlertHost (see utils/alertBridge), so all
// existing Alert.alert(...) call sites render this styled popup instead of the
// grey system dialog. Mirrors AlertHost.web.js and supports the same
// (title, message, buttons, options) API — button styles ('cancel' |
// 'destructive' | default), onPress callbacks, and options.cancelable.
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, Pressable, Animated, Easing } from 'react-native';
import { setAlertHost } from '../utils/alertBridge';
import { colors } from '../utils/theme';

export default function AlertHost() {
  const [cfg, setCfg] = useState(null);
  const scale = useRef(new Animated.Value(0.92)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setAlertHost((c) => setCfg(c));
    return () => setAlertHost(null);
  }, []);

  // Scale/fade the card in each time a new alert appears. Exit is instant
  // (matching the web dialog), so we never fade an empty backdrop.
  useEffect(() => {
    if (!cfg) return;
    scale.setValue(0.92);
    opacity.setValue(0);
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, friction: 7, tension: 90 }),
      Animated.timing(opacity, { toValue: 1, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start();
  }, [cfg]);

  const buttons = cfg && cfg.buttons && cfg.buttons.length ? cfg.buttons : [{ text: 'OK' }];
  const close = () => setCfg(null);
  const press = (b) => { close(); setTimeout(() => { try { b && b.onPress && b.onPress(); } catch (_) {} }, 0); };
  const onBackdrop = () => {
    if (cfg && cfg.options && cfg.options.cancelable === false) return;
    const cancel = buttons.find((b) => b.style === 'cancel');
    close();
    if (cancel && cancel.onPress) setTimeout(() => cancel.onPress(), 0);
  };

  const row = buttons.length === 2;

  return (
    <Modal visible={!!cfg} transparent animationType="none" statusBarTranslucent onRequestClose={onBackdrop}>
      <View style={st.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onBackdrop} />
        <Animated.View style={[st.card, { opacity, transform: [{ scale }] }]}>
          {!!(cfg && cfg.title) && <Text style={st.title}>{cfg.title}</Text>}
          {!!(cfg && cfg.message) && <Text style={st.message}>{cfg.message}</Text>}
          <View style={[st.btns, row ? st.btnsRow : st.btnsCol]}>
            {buttons.map((b, i) => {
              const destructive = b.style === 'destructive';
              const cancel = b.style === 'cancel';
              return (
                <TouchableOpacity
                  key={i}
                  style={[st.btn, row && { flex: 1 }, destructive && st.btnDestructive, cancel && st.btnCancel]}
                  onPress={() => press(b)}
                  activeOpacity={0.85}
                >
                  <Text style={[st.btnTxt, destructive && st.btnTxtDestructive, cancel && st.btnTxtCancel]}>
                    {b.text || 'OK'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(5,3,12,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    // Translucent dark-violet "glass": reads over the dimmed (0.82) backdrop so
    // the screen behind shows through faintly without washing the dialog out.
    backgroundColor: 'rgba(28,22,55,0.66)',
    borderRadius: 22,
    paddingVertical: 22,
    paddingHorizontal: 22,
    borderWidth: 1,
    borderColor: 'rgba(168,148,255,0.35)',
    shadowColor: '#7c3aed',
    shadowOpacity: 0.5,
    shadowRadius: 40,
    shadowOffset: { width: 0, height: 16 },
    elevation: 24,
  },
  title: { color: '#fff', fontSize: 18, fontWeight: '900', marginBottom: 8 },
  message: { color: colors.subtitle || '#a9a3bd', fontSize: 14.5, lineHeight: 21 },
  btns: { marginTop: 22, gap: 10 },
  btnsRow: { flexDirection: 'row' },
  btnsCol: { flexDirection: 'column' },
  btn: {
    paddingVertical: 13,
    paddingHorizontal: 18,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(139,92,246,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(139,92,246,0.45)',
  },
  btnTxt: { color: '#c4b5fd', fontSize: 15, fontWeight: '800' },
  btnCancel: { backgroundColor: 'rgba(255,255,255,0.06)', borderColor: 'rgba(255,255,255,0.14)' },
  btnTxtCancel: { color: colors.subtitle || '#a9a3bd' },
  btnDestructive: { backgroundColor: 'rgba(248,113,113,0.14)', borderColor: 'rgba(248,113,113,0.5)' },
  btnTxtDestructive: { color: '#f87171' },
});
