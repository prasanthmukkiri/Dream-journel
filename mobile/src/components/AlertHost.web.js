// Web-only themed replacement for the native Alert dialog. Mounted once near the
// app root; triggered imperatively via setAlertHost (see utils/webAlertBridge).
// Supports the same (title, message, buttons, options) API, including button
// styles ('cancel' | 'destructive' | default) and onPress callbacks.
import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { setAlertHost } from '../utils/webAlertBridge';
import { colors } from '../utils/theme';

export default function AlertHost() {
  const [cfg, setCfg] = useState(null);

  useEffect(() => {
    setAlertHost((c) => setCfg(c));
    return () => setAlertHost(null);
  }, []);

  if (!cfg) return null;

  const buttons = cfg.buttons && cfg.buttons.length ? cfg.buttons : [{ text: 'OK' }];
  const close = () => setCfg(null);
  const press = (b) => { close(); setTimeout(() => { try { b && b.onPress && b.onPress(); } catch (_) {} }, 0); };
  const onBackdrop = () => {
    if (cfg.options && cfg.options.cancelable === false) return;
    const cancel = buttons.find((b) => b.style === 'cancel');
    close();
    if (cancel && cancel.onPress) setTimeout(() => cancel.onPress(), 0);
  };

  const row = buttons.length === 2;

  return (
    <View style={st.overlay}>
      <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onBackdrop} />
      <View style={st.card}>
        {!!cfg.title && <Text style={st.title}>{cfg.title}</Text>}
        {!!cfg.message && <Text style={st.message}>{cfg.message}</Text>}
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
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(5,3,12,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    zIndex: 99999,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: colors.card || '#161226',
    borderRadius: 22,
    paddingVertical: 22,
    paddingHorizontal: 22,
    borderWidth: 1,
    borderColor: colors.border || 'rgba(255,255,255,0.12)',
    shadowColor: '#7c3aed',
    shadowOpacity: 0.5,
    shadowRadius: 40,
    shadowOffset: { width: 0, height: 16 },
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
