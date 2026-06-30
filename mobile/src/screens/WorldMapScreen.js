import React, { useState, useEffect, useRef } from 'react';
import { View, StyleSheet, ActivityIndicator, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { getDreamMap } from '../services/api';
import { colors, fontSize } from '../utils/theme';
import { getLocation } from '../utils/location';
import CoinsBadge from '../components/CoinsBadge';

// ── MapLibre GL: opens as a GLOBE centered on India, zooms into full street
// detail. Raster tiles (CARTO/Esri) so no API key needed. Runs in WebView. ──
const buildMapHTML = (points, arcs, focus) => `<!DOCTYPE html>
<html style="margin:0;height:100%">
<head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=10,user-scalable=yes">
<link href="https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.css" rel="stylesheet"/>
<style>
  html,body,#m{margin:0;padding:0;height:100%;width:100%;background:#08070e;}
  .maplibregl-popup-content{background:#15102a;color:#fff;border:1px solid rgba(139,92,246,.5);border-radius:12px;font-size:12.5px;line-height:1.4;padding:8px 12px;}
  .maplibregl-popup-tip{display:none;}
  .pin{width:16px;height:16px;position:relative;cursor:pointer;}
  .pin .core{position:absolute;inset:3px;border-radius:50%;background:var(--c);border:1.5px solid #fff;box-shadow:0 0 9px 1px var(--c);}
  .pin .ring{position:absolute;inset:0;border-radius:50%;background:var(--c);animation:pp 2.2s infinite ease-out;}
  @keyframes pp{0%{transform:scale(.5);opacity:.55}100%{transform:scale(2.7);opacity:0}}
  .pin.you .core{background:#22d3ee;box-shadow:0 0 13px 2px #22d3ee;}
  .pin.you .ring{background:#22d3ee;}
</style>
</head>
<body>
<div id="m"></div>
<script src="https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.js"></script>
<script>
  const pts = ${JSON.stringify(points)};
  const arcs = ${JSON.stringify(arcs || [])};
  const focus = ${JSON.stringify(focus || null)};

  function tilesFor(key){
    if (key === 'satellite') return ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'];
    const base = key === 'dark' ? 'dark_all' : 'rastertiles/voyager';
    return ['a','b','c','d'].map(s => 'https://' + s + '.basemaps.cartocdn.com/' + base + '/{z}/{x}/{y}.png');
  }
  function styleFor(key){
    return { version:8, sources:{ r:{ type:'raster', tiles:tilesFor(key), tileSize:256, attribution:'' } },
             layers:[{ id:'r', type:'raster', source:'r' }] };
  }

  const map = new maplibregl.Map({
    container: 'm',
    style: styleFor('streets'),
    center: [80, 22],   // India — always the starting position
    zoom: 2.3,          // zoomed out → globe
    attributionControl: false,
    dragRotate: true,
  });

  function addArcs(){
    if (!arcs.length || map.getSource('arcs')) return;
    map.addSource('arcs', { type:'geojson', data:{ type:'FeatureCollection', features: arcs.map(a => ({
      type:'Feature', geometry:{ type:'LineString', coordinates:[[a.s_lng, a.s_lat], [a.e_lng, a.e_lat]] }
    })) } });
    map.addLayer({ id:'arc-glow', type:'line', source:'arcs', paint:{ 'line-color':'#a855f7', 'line-width':6, 'line-opacity':0.16, 'line-blur':2 } });
    map.addLayer({ id:'arc-core', type:'line', source:'arcs', paint:{ 'line-color':'#d6c8ff', 'line-width':2.5, 'line-dasharray':[1,3] } });
  }

  // setProjection('globe') + arcs must be re-applied after every style change
  map.on('style.load', () => { try { map.setProjection({ type:'globe' }); } catch(e){} addArcs(); });

  map.on('load', () => {
    pts.forEach(d => {
      const el = document.createElement('div');
      el.className = 'pin'; el.style.setProperty('--c', d.color || '#8b5cf6');
      el.innerHTML = '<span class="ring"></span><span class="core"></span>';
      new maplibregl.Marker({ element: el }).setLngLat([d.lng, d.lat])
        .setPopup(new maplibregl.Popup({ offset:14, closeButton:false })
          .setHTML('<b>@' + (d.label || 'dreamer') + '</b>' + (d.mood ? '<br><span style="color:#c4b5fd">' + d.mood + '</span>' : '')))
        .addTo(map);
    });
    if (focus) {
      const el = document.createElement('div');
      el.className = 'pin you'; el.style.setProperty('--c', '#22d3ee');
      el.innerHTML = '<span class="ring"></span><span class="core"></span>';
      new maplibregl.Marker({ element: el }).setLngLat([focus.lng, focus.lat])
        .setPopup(new maplibregl.Popup({ offset:14, closeButton:false }).setHTML('<b>You</b>')).addTo(map);
    }
  });

  window.setLayer = (k) => map.setStyle(styleFor(k));
  window.zoomIn  = () => map.zoomIn();
  window.zoomOut = () => map.zoomOut();
  window.resetView = () => map.flyTo({ center:[80,22], zoom:2.3, duration:1400 });
  window.flyToMe = () => { if (focus) map.flyTo({ center:[focus.lng, focus.lat], zoom:10, duration:1800 }); else window.resetView(); };
</script>
</body></html>`;

const mockPoints = () => Array.from({ length: 24 }, (_, i) => ({
  lat: Math.random() * 140 - 70,
  lng: Math.random() * 360 - 180,
  label: `dreamer_${i}`,
  mood: 'neutral',
  color: ['#22d3ee', '#8b5cf6', '#ec4899', '#a78bfa'][i % 4],
}));

const colorFor = (d) => {
  const m = `${d.emotion || ''} ${d.mood || ''}`.toLowerCase();
  if (['scary', 'nightmare', 'fear', 'anx'].some(k => m.includes(k))) return '#ec4899';
  if (['happy', 'euphoric', 'joy', 'excit', 'peace', 'lucid'].some(k => m.includes(k))) return '#22d3ee';
  return '#8b5cf6';
};

export default function WorldMapScreen() {
  const [html, setHtml] = useState(null);
  const [webReady, setWebReady] = useState(false);
  const [dreamCount, setDreamCount] = useState(0);
  const [minimized, setMinimized] = useState(false);
  const [viewMode, setViewMode] = useState('streets');
  const webRef = useRef(null);

  const MODES = ['streets', 'dark', 'satellite'];
  const MODE_ICONS = { streets: 'map', dark: 'moon', satellite: 'earth' };
  const MODE_COLORS = { streets: '#81c784', dark: '#a78bfa', satellite: '#4fc3f7' };

  const cycleView = () => {
    const next = MODES[(MODES.indexOf(viewMode) + 1) % MODES.length];
    setViewMode(next);
    webRef.current?.injectJavaScript(`window.setLayer && window.setLayer('${next}');true;`);
  };
  const zoomIn = () => webRef.current?.injectJavaScript('window.zoomIn && window.zoomIn();true;');
  const zoomOut = () => webRef.current?.injectJavaScript('window.zoomOut && window.zoomOut();true;');
  const locateMe = () => webRef.current?.injectJavaScript('window.flyToMe && window.flyToMe();true;');

  useEffect(() => {
    (async () => {
      const focus = await getLocation();
      try {
        const { data } = await getDreamMap();
        const dreams = (data.dreams || []).filter(d => d.lat != null && d.lng != null);
        const arcs = data.arcs || [];
        setDreamCount(dreams.length);
        const pts = dreams.length
          ? dreams.map(d => ({ lat: d.lat, lng: d.lng, label: d.username || 'dreamer', mood: d.mood, color: colorFor(d) }))
          : (__DEV__ ? mockPoints() : []);
        setHtml(buildMapHTML(pts, arcs, focus));
      } catch {
        const pts = __DEV__ ? mockPoints() : [];
        setDreamCount(pts.length);
        setHtml(buildMapHTML(pts, [], focus));
      }
    })();
  }, []);

  return (
    <View style={s.container}>
      <View style={s.livePill} pointerEvents="none">
        <View style={s.liveDot} />
        <Text style={s.liveText}>LIVE · {dreamCount} dream{dreamCount === 1 ? '' : 's'} · 24h</Text>
      </View>

      <View style={s.mapCoins} pointerEvents="box-none"><CoinsBadge /></View>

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
          style={[s.web, minimized && s.webMinimized]}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          geolocationEnabled
          onLoad={() => setWebReady(true)}
          allowsInlineMediaPlayback
          androidLayerType="hardware"
        />
      )}

      <View style={s.controls}>
        <TouchableOpacity style={s.ctrlBtn} onPress={zoomIn} activeOpacity={0.75}>
          <Ionicons name="add" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={s.ctrlDivider} />
        <TouchableOpacity style={s.ctrlBtn} onPress={zoomOut} activeOpacity={0.75}>
          <Ionicons name="remove" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={s.ctrlDivider} />
        <TouchableOpacity style={s.ctrlBtn} onPress={locateMe} activeOpacity={0.75}>
          <Ionicons name="locate" size={19} color="#22d3ee" />
        </TouchableOpacity>
        <View style={s.ctrlDivider} />
        <TouchableOpacity style={s.ctrlBtn} onPress={() => setMinimized(v => !v)} activeOpacity={0.75}>
          <Ionicons name={minimized ? 'expand' : 'contract'} size={18} color={minimized ? '#22d3ee' : '#a78bfa'} />
        </TouchableOpacity>
      </View>

      <TouchableOpacity style={s.viewPill} onPress={cycleView} activeOpacity={0.8}>
        <Ionicons name={MODE_ICONS[viewMode]} size={14} color={MODE_COLORS[viewMode]} />
        <Text style={[s.viewPillText, { color: MODE_COLORS[viewMode] }]}>{viewMode.toUpperCase()}</Text>
      </TouchableOpacity>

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
  livePill: { position: 'absolute', top: 14, left: 16, zIndex: 20, flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.7)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(34,211,238,0.4)', gap: 6 },
  mapCoins: { position: 'absolute', top: 58, right: 16, zIndex: 21 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#22d3ee' },
  liveText: { color: '#22d3ee', fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  controls: { position: 'absolute', top: 14, right: 16, zIndex: 20, backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 14, borderWidth: 1, borderColor: 'rgba(139,92,246,0.35)', overflow: 'hidden' },
  ctrlBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  ctrlDivider: { height: 1, marginHorizontal: 8, backgroundColor: 'rgba(139,92,246,0.2)' },
  viewPill: { position: 'absolute', bottom: 24, left: 16, zIndex: 20, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.7)', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' },
  viewPillText: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  legend: { position: 'absolute', bottom: 24, right: 16, backgroundColor: 'rgba(0,0,0,0.72)', borderRadius: 12, padding: 10, gap: 7, borderWidth: 1, borderColor: 'rgba(139,92,246,0.25)' },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { color: colors.subtitle, fontSize: 11 },
});
