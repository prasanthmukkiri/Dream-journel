import React, { useState, useEffect, useRef } from 'react';
import { View, StyleSheet, ActivityIndicator, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import Constants from 'expo-constants';
import { getDreamMap } from '../services/api';
import { colors, fontSize } from '../utils/theme';
import { getLocation } from '../utils/location';
import { buildDreamMapHTML } from '../utils/dreamMapHtml';

// Mapbox public token (pk.* — public by design, same one the web uses).
// Read from app.json extra when available; hardcoded fallback guarantees the
// full-quality map even if the cached Expo manifest hasn't reloaded app.json.
const MAPBOX_TOKEN =
  Constants?.expoConfig?.extra?.MAPBOX_TOKEN ||
  Constants?.manifest?.extra?.MAPBOX_TOKEN ||
  'pk.eyJ1IjoicHJhc2FudGhtdWtraXJpIiwiYSI6ImNtcmtiOWk4MDI2cXoyeXF6MnpraHE5aW0ifQ.sKwIW08YS519zrzlVolQew';



const colorFor = (d) => {
  const m = `${d.emotion || ''} ${d.mood || ''}`.toLowerCase();
  if (['scary', 'nightmare', 'fear', 'anx'].some(k => m.includes(k))) return '#ec4899';
  if (['happy', 'euphoric', 'joy', 'excit', 'peace', 'lucid'].some(k => m.includes(k))) return '#22d3ee';
  return '#8b5cf6';
};

export default function WorldMapScreen({ navigation }) {
  const [html, setHtml] = useState(null);
  const [webReady, setWebReady] = useState(false);
  const [dreamCount, setDreamCount] = useState(0);
  const webRef = useRef(null);

  const zoomIn = () => webRef.current?.injectJavaScript('window.zoomIn && window.zoomIn();true;');
  const zoomOut = () => webRef.current?.injectJavaScript('window.zoomOut && window.zoomOut();true;');
  const locateMe = () => webRef.current?.injectJavaScript('window.flyToMe && window.flyToMe();true;');

  useEffect(() => {
    (async () => {
      // Fetch the dream data and the device location IN PARALLEL, and never let a
      // slow GPS fix gate the globe: location only decides the initial centre, so
      // cap the wait at 1.5s and fall back to a world view. Previously these ran
      // serially (GPS → then network), so a slow/denied GPS delayed the whole map.
      const locWithTimeout = Promise.race([
        getLocation().catch(() => null),
        new Promise((r) => setTimeout(() => r(null), 1500)),
      ]);
      const [focus, mapRes] = await Promise.all([
        locWithTimeout,
        getDreamMap().catch(() => ({ data: { dreams: [], arcs: [] } })),
      ]);
      const data = mapRes?.data || { dreams: [], arcs: [] };
      const dreams = (data.dreams || []).filter(d => d.lat != null && d.lng != null);
      const arcs = data.arcs || [];
      setDreamCount(dreams.length);
      // Only REAL dreams posted with a location appear on the map — no mock dots.
      const pts = dreams.map(d => ({ id: d.id, lat: d.lat, lng: d.lng, label: d.username || 'dreamer', title: d.title, mood: d.mood, mine: !!d.mine, color: colorFor(d) }));
      setHtml(buildDreamMapHTML({ points: pts, arcs, focus, token: MAPBOX_TOKEN }));
    })();
  }, []);

  return (
    <View style={s.container}>
      <View style={s.livePill} pointerEvents="none">
        <View style={s.liveDot} />
        <Text style={s.liveText}>LIVE · {dreamCount} dream{dreamCount === 1 ? '' : 's'} · 48h</Text>
      </View>

      {!webReady && (
        <View style={s.loader}>
          <ActivityIndicator color="#8b5cf6" size="large" />
          <Text style={s.loaderText}>Loading dream globe…</Text>
        </View>
      )}

      {html && (
        <WebView
          ref={webRef}
          source={{ html }}
          style={s.web}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          geolocationEnabled
          onLoad={() => setWebReady(true)}
          onMessage={(e) => {
            // "View dream →" tapped inside the map → open the post.
            try {
              const m = JSON.parse(e.nativeEvent.data);
              if (m.type === 'openDream' && m.id) navigation.navigate('PostDetail', { postId: m.id });
            } catch (_) {}
          }}
          allowsInlineMediaPlayback
          androidLayerType="hardware"
        />
      )}

      <View style={s.controls}>
        <TouchableOpacity style={s.ctrlBtn} onPress={zoomIn} activeOpacity={0.8}>
          <Ionicons name="add" size={22} color="#fff" />
        </TouchableOpacity>
        <TouchableOpacity style={s.ctrlBtn} onPress={zoomOut} activeOpacity={0.8}>
          <Ionicons name="remove" size={22} color="#fff" />
        </TouchableOpacity>
        <TouchableOpacity style={[s.ctrlBtn, s.ctrlAccent]} onPress={locateMe} activeOpacity={0.8}>
          <Ionicons name="locate" size={20} color="#22d3ee" />
        </TouchableOpacity>
      </View>

      <View style={s.legend} pointerEvents="none">
        {[['#22d3ee', 'Happy'], ['#8b5cf6', 'Neutral'], ['#ec4899', 'Intense']].map(([c, l]) => (
          <View key={c} style={s.legendRow}>
            <View style={[s.dot, { backgroundColor: c }]} />
            <Text style={s.legendText}>{l}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#08070e' },
  web: { flex: 1, backgroundColor: '#08070e' },
  webMinimized: { height: 220 },
  loader: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: '#08070e', zIndex: 10, gap: 14 },
  loaderText: { color: colors.subtitle, fontSize: fontSize.sm },
  livePill: { position: 'absolute', top: 14, left: 16, zIndex: 20, flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(7,3,18,0.78)', paddingHorizontal: 13, paddingVertical: 7, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(34,211,238,0.45)', gap: 6 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#22d3ee' },
  liveText: { color: '#22d3ee', fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  // Floating glassy circular buttons, right-centered (Snapchat-style)
  controls: { position: 'absolute', right: 14, top: '38%', zIndex: 20, gap: 12 },
  ctrlBtn: {
    width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(15,10,32,0.82)', borderWidth: 1.5, borderColor: 'rgba(139,92,246,0.55)',
    shadowColor: '#a855f7', shadowOpacity: 0.5, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 8,
  },
  ctrlAccent: { borderColor: 'rgba(34,211,238,0.6)', shadowColor: '#22d3ee' },
  legend: { position: 'absolute', bottom: 24, right: 16, backgroundColor: 'rgba(0,0,0,0.72)', borderRadius: 12, padding: 10, gap: 7, borderWidth: 1, borderColor: 'rgba(139,92,246,0.25)' },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { color: colors.subtitle, fontSize: 11 },
});
