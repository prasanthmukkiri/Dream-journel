import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, StyleSheet, ActivityIndicator, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { useFocusEffect } from '@react-navigation/native';
import Constants from 'expo-constants';
import { getDreamMap } from '../services/api';
import { colors, fontSize, spacing, borderRadius } from '../utils/theme';
import { getLocation } from '../utils/location';
import { haptics } from '../utils/haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { onSocket } from '../services/socket';
import { buildDreamMapHTML, jsonForScript } from '../utils/dreamMapHtml';

// Mapbox public token (pk.* — public by design, same one the web uses).
// Read from app.json extra when available; hardcoded fallback guarantees the
// full-quality map even if the cached Expo manifest hasn't reloaded app.json.
const MAPBOX_TOKEN =
  Constants?.expoConfig?.extra?.MAPBOX_TOKEN ||
  Constants?.manifest?.extra?.MAPBOX_TOKEN ||
  'pk.eyJ1IjoicHJhc2FudGhtdWtraXJpIiwiYSI6ImNtcmtiOWk4MDI2cXoyeXF6MnpraHE5aW0ifQ.sKwIW08YS519zrzlVolQew';



// The map tab stays mounted, so without this it would show whatever was true
// the first time it opened. Coming back after this long refetches quietly.
const REFRESH_AFTER_MS = 30 * 1000;

const colorFor = (d) => {
  const m = `${d.emotion || ''} ${d.mood || ''}`.toLowerCase();
  if (['scary', 'nightmare', 'fear', 'anx'].some(k => m.includes(k))) return '#ec4899';
  if (['happy', 'euphoric', 'joy', 'excit', 'peace', 'lucid'].some(k => m.includes(k))) return '#22d3ee';
  return '#8b5cf6';
};

// Only REAL dreams posted with a location appear on the map — no mock dots.
const shape = (data) => (data.dreams || [])
  .filter(d => d.lat != null && d.lng != null)
  .map(d => ({ id: d.id, lat: d.lat, lng: d.lng, label: d.username || 'dreamer', title: d.title, mood: d.mood, mine: !!d.mine, color: colorFor(d) }));

export default function WorldMapScreen({ navigation }) {
  const [html, setHtml] = useState(null);
  const [webReady, setWebReady] = useState(false);
  const [dreamCount, setDreamCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const webRef = useRef(null);

  const focusRef = useRef(null);     // device location — asked for once per session
  const ptsRef = useRef([]);        // what is currently plotted, mirrored from the map
  const meRef = useRef(null);       // own username, so a live dot of mine reads as mine
  const lastLoadRef = useRef(0);
  const busyRef = useRef(false);

  const zoomIn = () => webRef.current?.injectJavaScript('window.zoomIn && window.zoomIn();true;');
  const zoomOut = () => webRef.current?.injectJavaScript('window.zoomOut && window.zoomOut();true;');
  const locateMe = () => webRef.current?.injectJavaScript('window.flyToMe && window.flyToMe();true;');

  useEffect(() => {
    AsyncStorage.getItem('user')
      .then((raw) => { try { meRef.current = JSON.parse(raw || '{}').username || null; } catch (_) {} })
      .catch(() => {});
  }, []);

  const load = useCallback(async ({ initial = false } = {}) => {
    if (busyRef.current) return;
    busyRef.current = true;
    if (!initial) setRefreshing(true);
    try {
      let focus = focusRef.current;
      let mapRes;
      if (initial) {
        // Fetch the dream data and the device location IN PARALLEL, and never let a
        // slow GPS fix gate the globe: location only decides the initial centre, so
        // cap the wait at 1.5s and fall back to a world view. Previously these ran
        // serially (GPS → then network), so a slow/denied GPS delayed the whole map.
        const locWithTimeout = Promise.race([
          getLocation().catch(() => null),
          new Promise((r) => setTimeout(() => r(null), 1500)),
        ]);
        const [f, res] = await Promise.all([
          locWithTimeout,
          getDreamMap().catch(() => ({ data: { dreams: [], arcs: [] } })),
        ]);
        focus = f;
        focusRef.current = f;
        mapRes = res;
      } else {
        // A refresh that fails leaves the globe exactly as it was — a stale map
        // beats an error screen over something the viewer is already reading.
        mapRes = await getDreamMap().catch(() => null);
        if (!mapRes) return;
      }
      const data = mapRes?.data || { dreams: [], arcs: [] };
      const pts = shape(data);
      const arcs = data.arcs || [];
      ptsRef.current = pts;
      setDreamCount(pts.length);
      lastLoadRef.current = Date.now();
      if (initial) {
        setHtml(buildDreamMapHTML({ points: pts, arcs, focus, token: MAPBOX_TOKEN }));
      } else {
        // Swap the data inside the page that is already running. Rebuilding the
        // HTML would reload the WebView and throw away the viewer's pan and zoom.
        webRef.current?.injectJavaScript(
          `window.setDreams && window.setDreams(${jsonForScript(pts)}, ${jsonForScript(arcs)});true;`
        );
      }
    } finally {
      busyRef.current = false;
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load({ initial: true }); }, [load]);

  // Tab screens stay mounted, so returning to the map does not remount it.
  // Refetch on focus when the dots have had time to go stale.
  useFocusEffect(useCallback(() => {
    if (!lastLoadRef.current) return;                       // first load is still running
    if (Date.now() - lastLoadRef.current < REFRESH_AFTER_MS) return;
    load();
  }, [load]));

  // A dream published anywhere in the world lands on the globe as it happens,
  // with no refetch: the server sends the one new dot, already checked against
  // the same visibility rules the map query uses.
  useEffect(() => onSocket('dream:pin', (d) => {
    if (!d || d.lat == null || d.lng == null) return;
    if (ptsRef.current.some((p) => p.id === d.id)) return;      // already plotted
    const pt = {
      id: d.id, lat: d.lat, lng: d.lng, label: d.username || 'dreamer', title: d.title,
      mood: d.mood, mine: !!(meRef.current && d.username === meRef.current), color: colorFor(d),
    };
    ptsRef.current = ptsRef.current.concat([pt]);
    setDreamCount(ptsRef.current.length);
    webRef.current?.injectJavaScript(
      `window.addDream && window.addDream(${jsonForScript(pt)});true;`
    );
  }), []);

  // Tapping Map while the map is already open means "refresh now". That press
  // fires no focus event, so listen for it directly — and skip the staleness
  // window, because an explicit tap should always refetch.
  useEffect(() => navigation.addListener('tabPress', () => {
    if (!navigation.isFocused()) return;                    // this press is just navigating here
    haptics.select();
    load();
  }), [navigation, load]);

  // One source of truth: the empty card, the zoom controls and the colour
  // legend all key off this, so they can never disagree about whether the map
  // has anything on it.
  const showEmpty = webReady && !refreshing && dreamCount === 0;

  return (
    <View style={s.container}>
      <View style={s.livePill} pointerEvents="none">
        {refreshing
          ? <ActivityIndicator size="small" color="#22d3ee" style={s.liveSpin} />
          : <View style={s.liveDot} />}
        <Text style={s.liveText}>LIVE · {dreamCount} dream{dreamCount === 1 ? '' : 's'} · 48h</Text>
      </View>

      {!webReady && (
        <View style={s.loader}>
          <ActivityIndicator color="#8b5cf6" size="large" />
          <Text style={s.loaderText}>Loading dream globe…</Text>
        </View>
      )}

      {/* An empty map is the normal state at this hour, not a fault — the map
          only ever holds the last 48 hours. Saying so, and offering the one
          action that fills it, beats leaving someone staring at bare geography
          wondering whether the feature is broken. */}
      {showEmpty && (
        <View style={s.emptyWrap} pointerEvents="box-none">
          <View style={s.emptyCard}>
            <Text style={s.emptyTitle}>No dreams on the map yet</Text>
            <Text style={s.emptyBody}>
              The map shows dreams from the last 48 hours. Record one with your location on and you’ll be the first light tonight.
            </Text>
            <TouchableOpacity
              style={s.emptyBtn}
              onPress={() => { haptics.select(); navigation.navigate('Record'); }}
              activeOpacity={0.85}
            >
              <Ionicons name="mic" size={15} color="#fff" />
              <Text style={s.emptyBtnText}>Record a dream</Text>
            </TouchableOpacity>
          </View>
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
          onLoad={() => {
            setWebReady(true);
            // A live pin can land between building the HTML and the page being
            // ready to receive it. Push what we hold so the two always agree.
            webRef.current?.injectJavaScript(
              `window.setDreams && window.setDreams(${jsonForScript(ptsRef.current)});true;`
            );
          }}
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

      {/* Hidden while the empty card is up: they sit at the same height and
          drew straight over it, and with nothing on the map there is nothing
          to zoom to or locate. They come back the moment a dream lands. */}
      {!showEmpty && (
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
      )}

      {/* The legend explains dot colours — meaningless with no dots. */}
      {!showEmpty && <View style={s.legend} pointerEvents="none">
        {[['#22d3ee', 'Happy'], ['#8b5cf6', 'Neutral'], ['#ec4899', 'Intense']].map(([c, l]) => (
          <View key={c} style={s.legendRow}>
            <View style={[s.dot, { backgroundColor: c }]} />
            <Text style={s.legendText}>{l}</Text>
          </View>
        ))}
      </View>}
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
  liveSpin: { width: 7, height: 7, transform: [{ scale: 0.55 }] },
  liveText: { color: '#22d3ee', fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  // Sits above the map but lets taps through around the card, so the globe is
  // still pannable while the message is up.
  emptyWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', zIndex: 15, paddingHorizontal: spacing.lg },
  emptyCard: { backgroundColor: 'rgba(7,3,18,0.9)', borderRadius: borderRadius.lg, borderWidth: 1, borderColor: 'rgba(139,92,246,0.35)', padding: spacing.lg, alignItems: 'center', gap: 10, maxWidth: 340 },
  emptyTitle: { color: colors.text, fontSize: fontSize.md, fontWeight: '800', textAlign: 'center' },
  emptyBody: { color: colors.subtitle, fontSize: fontSize.sm, lineHeight: 20, textAlign: 'center' },
  emptyBtn: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 4, backgroundColor: '#7c3aed', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 50 },
  emptyBtnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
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
