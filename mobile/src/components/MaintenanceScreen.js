import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, DeviceEventEmitter } from 'react-native';
import { getStatus } from '../services/api';

// Full-screen "under maintenance" overlay. Shown when the API layer emits the
// global `maintenance` event (a content request came back 503 { maintenance:true }
// because an admin turned maintenance / app-off on). While visible it polls the
// ungated /api/status probe and dismisses itself the moment maintenance lifts,
// so users recover without force-quitting the app.
const DEFAULT_MSG = 'Hallune is undergoing maintenance. We’ll be back shortly.';

export default function MaintenanceScreen() {
  const [active, setActive] = useState(false);
  const [message, setMessage] = useState(DEFAULT_MSG);
  const [checking, setChecking] = useState(false);
  const pollRef = useRef(null);

  const check = async () => {
    setChecking(true);
    try {
      const { data } = await getStatus();
      if (!data?.maintenance) { setActive(false); return; }
      if (data.message) setMessage(data.message);
    } catch (_) { /* still down / offline — keep the screen up */ }
    finally { setChecking(false); }
  };

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('maintenance', (msg) => {
      setMessage(msg || DEFAULT_MSG);
      setActive(true);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!active) return;
    pollRef.current = setInterval(check, 15000); // auto-recover when maintenance lifts
    return () => clearInterval(pollRef.current);
  }, [active]);

  if (!active) return null;

  return (
    <View style={s.overlay}>
      <Text style={s.icon}>🌙</Text>
      <Text style={s.title}>We’ll be right back</Text>
      <Text style={s.msg}>{message}</Text>
      <TouchableOpacity style={s.btn} onPress={check} disabled={checking} activeOpacity={0.85}>
        {checking ? <ActivityIndicator color="#fff" /> : <Text style={s.btnTxt}>Try again</Text>}
      </TouchableOpacity>
      <Text style={s.foot}>This screen will clear automatically once we’re back.</Text>
    </View>
  );
}

const s = StyleSheet.create({
  overlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 9999, elevation: 9999,
    backgroundColor: '#0a0015', alignItems: 'center', justifyContent: 'center', padding: 32,
  },
  icon: { fontSize: 54, marginBottom: 16 },
  title: { color: '#fbfaff', fontSize: 22, fontWeight: '800', textAlign: 'center', marginBottom: 10 },
  msg: { color: '#a79fc0', fontSize: 15, textAlign: 'center', lineHeight: 23, marginBottom: 26, maxWidth: 340 },
  btn: { backgroundColor: '#7c3aed', borderRadius: 999, paddingHorizontal: 34, paddingVertical: 14, minWidth: 160, alignItems: 'center' },
  btnTxt: { color: '#fff', fontSize: 15, fontWeight: '800' },
  foot: { color: '#6b6482', fontSize: 12, textAlign: 'center', marginTop: 18 },
});
