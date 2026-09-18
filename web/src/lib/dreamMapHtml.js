// ─────────────────────────────────────────────────────────────────────────
//  Hallune Dream Map — ONE HTML template shared by Android (WebView) and the
//  website (iframe srcDoc). KEEP IN SYNC with mobile/src/utils/dreamMapHtml.js.
//
//  With a Mapbox token → Mapbox GL JS v3: a cartoon "toon" globe (cream land,
//  teal water, candy parks) with atmosphere + stars — the Snap-Map look.
//  Without a token → MapLibre + raster tiles fallback so the map always works.
//
//  Data: points  [{ lat, lng, label, title, mood, color, mine }]
//        arcs    [{ s_lat, s_lng, e_lat, e_lng }]  ← dream-match lightning
//        focus   { lat, lng } | null               ← the viewer ("You" pin)
// ─────────────────────────────────────────────────────────────────────────
// JSON bound for a <script> block or an injectJavaScript() string. Dream
// titles and usernames are user-written, and plain JSON.stringify escapes
// neither `<` nor the U+2028/U+2029 line terminators — so a dream titled
// "</script>..." would close the tag and run as markup. Escaping `<` closes
// that off wherever this data is embedded in code.
export const jsonForScript = (v) => JSON.stringify(v === undefined ? null : v)
  .replace(/</g, '\\u003c')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');

export const buildDreamMapHTML = ({ points = [], arcs = [], focus = null, token = '' }) => `<!DOCTYPE html>
<html style="margin:0;height:100%">
<head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=10,user-scalable=yes">
${token
    ? `<link href="https://api.mapbox.com/mapbox-gl-js/v3.6.0/mapbox-gl.css" rel="stylesheet"/>`
    : `<link href="https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.css" rel="stylesheet"/>`}
<style>
  html,body,#m{margin:0;padding:0;height:100%;width:100%;background:#070312;}
  .mapboxgl-popup-content,.maplibregl-popup-content{background:rgba(21,16,42,.95);color:#fff;border:1px solid rgba(168,85,247,.55);border-radius:14px;font-size:13px;line-height:1.45;padding:10px 14px;box-shadow:0 10px 36px rgba(0,0,0,.65),0 0 24px rgba(139,92,246,.25);backdrop-filter:blur(6px);}
  .mapboxgl-popup-tip,.maplibregl-popup-tip{display:none;}
  /* Required by Mapbox free-tier ToS + OSM license — kept, but as small and
     subtle as allowed: tiny dim logo + attribution collapsed into an (i). */
  .mapboxgl-ctrl-logo{transform:scale(.72);transform-origin:bottom left;opacity:.28;}
  .mapboxgl-ctrl-attrib{opacity:.35;}
  .mapboxgl-ctrl-attrib.mapboxgl-compact,.maplibregl-ctrl-attrib.maplibregl-compact{min-height:20px;}
  .mapboxgl-ctrl-attrib-button,.maplibregl-ctrl-attrib-button{width:20px;height:20px;}
  .open-btn{margin-top:8px;padding:7px 12px;border-radius:999px;text-align:center;font-weight:800;font-size:12px;
    background:linear-gradient(90deg,#7c3aed,#ec4899);color:#fff;cursor:pointer;user-select:none;}
  .open-btn:active{opacity:.8;}
</style>
</head>
<body>
<div id="m"></div>
${token
    ? `<script src="https://api.mapbox.com/mapbox-gl-js/v3.6.0/mapbox-gl.js"></script>`
    : `<script src="https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.js"></script>`}
<script>
  const TOKEN = ${jsonForScript(token || '')};
  let   pts   = ${jsonForScript(points)};
  let   arcs  = ${jsonForScript(arcs)};
  const focus = ${jsonForScript(focus)};
  const GL = TOKEN ? mapboxgl : maplibregl;
  if (TOKEN) mapboxgl.accessToken = TOKEN;

  // ── single style: TOON (cartoon recolor of Mapbox streets) ────────────
  const STREETS = 'mapbox://styles/mapbox/streets-v12';   // base for the toon recolor
  function rasterStyle(){
    const tiles = ['a','b','c','d'].map(s => 'https://' + s + '.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png');
    return { version:8, sources:{ r:{ type:'raster', tiles, tileSize:256, attribution:'' } }, layers:[{ id:'r', type:'raster', source:'r' }] };
  }

  // Cinematic intro: open as a spinning globe in space, then sweep down and
  // land on the whole of India (Kashmir → Kanyakumari). fitBounds adapts to
  // ANY screen shape, so narrow phones show the complete country too.
  const INDIA = [[67.5, 6.0], [98.0, 36.5]]; // [west,south],[east,north]
  const FIT = { padding: { top: 70, bottom: 60, left: 24, right: 24 } };
  const map = new GL.Map({
    container:'m',
    style: TOKEN ? STREETS : rasterStyle(),
    center: [80.0, 22.5],  // central India — the map opens here directly
    zoom: 3.7,             // roughly frames the subcontinent on first paint
    attributionControl: false,
    dragRotate: true,
    projection: 'globe',
    antialias: true,
  });

  // ── open straight on India — no globe spin, so it's usable immediately ──
  // A short fitBounds precisely frames the whole country (adapts to any screen)
  // starting from the near-India view above, so it's a small, fast settle.
  let introDone = false;
  function playIntro(){
    if (introDone) return; introDone = true;
    map.fitBounds(INDIA, Object.assign({}, FIT, { duration: 650 }));
  }
  // Any user gesture skips straight to manual control.
  ['mousedown','touchstart','wheel'].forEach(ev =>
    map.getContainer().addEventListener(ev, () => { introDone = true; }));
  // Attribution collapsed to a tiny (i) — expandable, so it stays compliant.
  try { map.addControl(new GL.AttributionControl({ compact: true }), 'bottom-right'); } catch(e){}

  // ── TOON: a Snap-Map-style recolor of Mapbox streets ──────────────────
  //
  //  One warm, high-key palette. The look is soft GROUND with crisp
  //  STRUCTURE: cream land, muted sage terrain, soft aqua water — and then
  //  white roads drawn clearly on top. That contrast is what makes Snap's map
  //  read as friendly rather than washed out.
  //
  //  Two earlier attempts got it wrong in opposite directions. The first left
  //  water at a neon #4FC8F0 and painted all terrain candy green, which was
  //  lurid. The second muted the land but kept the neon water and faded the
  //  roads almost to nothing — soft and harsh at once, with no structure left.
  //  Saturation lives in the dream dots, never in the basemap; the basemap's
  //  job is to be a warm surface those dots sit on.
  // Terrain green, dialled in against the owner's eye rather than mine. Two
  // rejected endpoints, both tried on a real device:
  //   #EAE7D1  warm khaki      -> "still looks white ish"
  //   #9EE37D  candy green     -> "its too much greenary"
  // #C4E5A7 is the midpoint: unmistakably green land, without the neon. If it
  // needs moving again, move it ALONG that line rather than inventing a new hue.
  const TOON = {
    land:      '#F9F2DF',  // cream, for the bits that are not vegetation
    terrain:   '#C4E5A7',  // soft leaf green — see the note below before changing
    park:      '#ADDB8A',  // parks a shade deeper so they still read as parks
    water:     '#4FC8F0',  // bright teal — it is meant to pop against the green
    sand:      '#FBE7A6',
    snow:      '#FFFFFF',
    building:  '#F1E4C7',
    buildingEdge: '#DCC89D',
    road:      '#FFFFFF',
    roadCase:  '#E5D7B6',
    highway:   '#FFD166',  // warm amber, clearly drawn on the green
    highwayCase: '#F0B429',
    rail:      '#DCCBA8',
    boundary:  '#C9A7E0',
    label:     '#4A3B2A',  // dark brown on a fat white halo — readable on green
  };

  function cartoonize(){
    if (!TOKEN) return;
    const style = map.getStyle(); if (!style || !style.layers) return;
    const P = (id, prop, val) => { try { map.setPaintProperty(id, prop, val); } catch(e){} };
    style.layers.forEach(l => {
      const id = l.id;
      if (l.type === 'background') P(id, 'background-color', TOON.land);
      if (l.type === 'fill') {
        if (/water|ocean|sea|lake/.test(id)) P(id, 'fill-color', TOON.water);
        // Broad terrain and discrete parks are separate rules on purpose: a
        // landcover layer blankets whole countries at low zoom, so a park green
        // applied here turns an entire subcontinent one colour.
        else if (/landcover|vegetation|national|scrub/.test(id)) { P(id, 'fill-color', TOON.terrain); P(id, 'fill-opacity', 1); }
        else if (/park|grass|pitch|golf|cemet|wood|forest/.test(id)) P(id, 'fill-color', TOON.park);
        else if (/sand|beach/.test(id)) P(id, 'fill-color', TOON.sand);
        else if (/snow|glacier|ice/.test(id)) P(id, 'fill-color', TOON.snow);
        else if (/building/.test(id)) { P(id, 'fill-color', TOON.building); P(id, 'fill-outline-color', TOON.buildingEdge); }
        else if (/landuse|land-structure|airport|industr/.test(id)) P(id, 'fill-color', TOON.land);
      }
      if (l.type === 'line') {
        if (/waterway|river|canal|stream/.test(id)) P(id, 'line-color', TOON.water);
        else if (/motorway|trunk/.test(id)) P(id, 'line-color', /case/.test(id) ? TOON.highwayCase : TOON.highway);
        else if (/primary|secondary|tertiary|street|road|minor|service|path|track|link|pedestrian/.test(id)) P(id, 'line-color', /case/.test(id) ? TOON.roadCase : TOON.road);
        else if (/admin|boundary/.test(id)) { P(id, 'line-color', TOON.boundary); P(id, 'line-dasharray', [2,2]); }
        else if (/rail|transit|ferry|aeroway/.test(id)) P(id, 'line-color', TOON.rail);
      }
      // Dark brown on a FAT white halo. The halo has to be thick to stay
      // readable over the green — thinning it was part of what washed the map out.
      if (l.type === 'symbol') { P(id, 'text-color', TOON.label); P(id, 'text-halo-color', '#FFFFFF'); P(id, 'text-halo-width', 1.6); }
      if (l.type === 'fill-extrusion') P(id, 'fill-extrusion-color', TOON.building);
      if (l.type === 'hillshade') P(id, 'hillshade-exaggeration', 0.15);
    });
  }

  // ── atmosphere: bright playful halo around the toon globe ─────────────
  function setAtmosphere(){
    if (!map.setFog) return;
    try {
      map.setFog({
        'color': 'rgba(125, 200, 255, 0.55)',
        'high-color': 'rgba(80, 140, 255, 0.45)',
        'horizon-blend': 0.14,
        'space-color': '#0b0a2a',
        'star-intensity': 0.65,
      });
    } catch(e){}
  }

  // ── curved lightning arcs between matched dreams ──────────────────────
  function arcCoords(a){
    const s = [a.s_lng, a.s_lat], e = [a.e_lng, a.e_lat];
    let dLng = e[0] - s[0];
    if (dLng > 180) e[0] -= 360; else if (dLng < -180) e[0] += 360;
    const steps = 48, out = [];
    const dist = Math.hypot(e[0]-s[0], e[1]-s[1]);
    const lift = Math.min(14, dist * 0.18);
    for (let i = 0; i <= steps; i++){
      const t = i/steps;
      out.push([ s[0] + (e[0]-s[0])*t, s[1] + (e[1]-s[1])*t + Math.sin(Math.PI*t)*lift ]);
    }
    return out;
  }

  function arcFeatures(){
    return { type:'FeatureCollection',
      features: arcs.map(a => ({ type:'Feature', properties:{}, geometry:{ type:'LineString', coordinates: arcCoords(a) } })) };
  }

  let dashStep = 0;
  const DASHES = [[0,4,3],[1,4,2],[2,4,1],[3,4,0]];
  // One expanding ring marks a dream that lands while you are watching.
  const ARRIVAL_MS = 2400;
  let arrivalAt = 0;
  function addArcs(){
    if (!arcs.length || map.getSource('arcs')) return;
    map.addSource('arcs', { type:'geojson', lineMetrics:true, data: arcFeatures() });
    map.addLayer({ id:'arc-glow-outer', type:'line', source:'arcs',
      paint:{ 'line-color':'#ec4899', 'line-width':12, 'line-opacity':0.16, 'line-blur':8 } });
    map.addLayer({ id:'arc-glow', type:'line', source:'arcs',
      paint:{ 'line-color':'#a855f7', 'line-width':5.5, 'line-opacity':0.45, 'line-blur':2.5 } });
    // rainbow energy core: cyan → violet → pink along the line
    try {
      map.addLayer({ id:'arc-core', type:'line', source:'arcs',
        paint:{ 'line-width':2.4, 'line-gradient':[ 'interpolate', ['linear'], ['line-progress'],
          0, '#22d3ee', 0.5, '#c084fc', 1, '#ec4899' ] } });
    } catch(e){
      map.addLayer({ id:'arc-core', type:'line', source:'arcs', paint:{ 'line-color':'#e9d5ff', 'line-width':2.4 } });
    }
    // white spark marching along the arc (the "electric" pulse)
    map.addLayer({ id:'arc-spark', type:'line', source:'arcs',
      paint:{ 'line-color':'#ffffff', 'line-width':1.6, 'line-dasharray': DASHES[0], 'line-opacity':0.95 } });
  }
  setInterval(() => {
    if (!map.getLayer || !map.getLayer('arc-spark')) return;
    dashStep = (dashStep + 1) % DASHES.length;
    try { map.setPaintProperty('arc-spark', 'line-dasharray', DASHES[dashStep]); } catch(e){}
  }, 130);

  // ── dream dots as GL circle layers — clipped correctly by the globe ───
  //  (DOM markers float over the far side of the sphere; layers don't.)
  // Rebuilt from the pts array on demand, so a refresh swaps the data under
  // existing layers rather than reloading the page and losing the view.
  function dotFeatures(){
    const feats = pts.map(d => ({ type:'Feature',
      properties:{ id: d.id || '', color: d.color || '#8b5cf6', title: d.title || '', label: d.label || 'dreamer', mood: d.mood || '', you: !!d.mine },
      geometry:{ type:'Point', coordinates:[d.lng, d.lat] } }));
    if (focus) feats.push({ type:'Feature', properties:{ id:'', color:'#22d3ee', title:'', label:'', mood:'', you:true, isFocus:true },
      geometry:{ type:'Point', coordinates:[focus.lng, focus.lat] } });
    return feats;
  }

  function addDots(){
    if (map.getSource('dreams')) return;
    map.addSource('dreams', { type:'geojson', data:{ type:'FeatureCollection', features: dotFeatures() } });
    // Each dream is a luminous orb: a soft ambient bloom, an expanding "ping"
    // ring, a vivid glow, a solid core, and a bright hot centre — so it reads
    // like a glowing point of light rather than a flat dot.
    map.addLayer({ id:'dream-bloom', type:'circle', source:'dreams',
      paint:{ 'circle-color':['get','color'], 'circle-radius':['case',['get','you'],22,16],
              'circle-opacity':0.16, 'circle-blur':1, 'circle-pitch-alignment':'map' } });
    map.addLayer({ id:'dream-pulse', type:'circle', source:'dreams',
      paint:{ 'circle-color':'rgba(0,0,0,0)', 'circle-radius':8,
              'circle-stroke-color':['get','color'], 'circle-stroke-width':2, 'circle-stroke-opacity':0.5,
              'circle-pitch-alignment':'map' } });
    map.addLayer({ id:'dream-glow', type:'circle', source:'dreams',
      paint:{ 'circle-color':['get','color'], 'circle-radius':['case',['get','you'],12,9.5],
              'circle-opacity':0.55, 'circle-blur':0.55 } });
    map.addLayer({ id:'dream-core', type:'circle', source:'dreams',
      paint:{ 'circle-color':['get','color'],
              'circle-radius':['case', ['get','you'], 7, 5.5],
              'circle-stroke-color':'#ffffff', 'circle-stroke-width':1.3, 'circle-stroke-opacity':0.85 } });
    map.addLayer({ id:'dream-hot', type:'circle', source:'dreams',
      paint:{ 'circle-color':'#ffffff', 'circle-radius':['case',['get','you'],2.6,2], 'circle-opacity':0.9 } });

    // Sits above the dots and is empty until a dream arrives live.
    map.addSource('arrival', { type:'geojson', data:{ type:'FeatureCollection', features:[] } });
    map.addLayer({ id:'arrival-ring', type:'circle', source:'arrival',
      paint:{ 'circle-color':'rgba(0,0,0,0)', 'circle-radius':8,
              'circle-stroke-color':'#22d3ee', 'circle-stroke-width':2.5, 'circle-stroke-opacity':0.9,
              'circle-pitch-alignment':'map' } });

    // Escape ALL user-derived text before it reaches setHTML — defense in depth.
    // title/label/mood are all untrusted; full entity-escaping prevents any tag
    // or attribute breakout even if upstream validation ever changes.
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
    const openPopup = (e) => {
      const f = e.features && e.features[0]; if (!f) return;
      const p = f.properties;
      let html = p.isFocus ? '<b>You</b>'
        : '<b>' + (p.title ? esc(p.title) : '@' + esc(p.label)) + '</b>'
          + (p.title ? '<br><span style="color:#9d93bd">@' + esc(p.label) + '</span>' : '')
          + (p.mood ? '<br><span style="color:#c4b5fd">✨ ' + esc(p.mood) + '</span>' : '');
      if (p.id) html += '<div class="open-btn" onclick="openDream(\\'' + p.id + '\\')">View dream →</div>';
      new GL.Popup({ offset:14, closeButton:false }).setLngLat(f.geometry.coordinates).setHTML(html).addTo(map);
    };
    // Bind to the glow too, so the whole orb is an easy tap target (esp. mobile).
    ['dream-core','dream-glow'].forEach((id) => {
      map.on('click', id, openPopup);
      map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
    });
  }

  // In-GL animation (stays glued to the globe): an expanding ping ring + a
  // gentle twinkle on the hot centre, so the field of dots feels alive.
  (function pulse(){
    const t = (Date.now() % 2600) / 2600;
    const tw = 0.72 + 0.28 * Math.sin(Date.now() / 480);
    try {
      if (map.getLayer && map.getLayer('dream-pulse')) {
        map.setPaintProperty('dream-pulse', 'circle-radius', 6 + t * 20);
        map.setPaintProperty('dream-pulse', 'circle-stroke-opacity', 0.55 * (1 - t));
      }
      if (map.getLayer && map.getLayer('dream-hot')) {
        map.setPaintProperty('dream-hot', 'circle-opacity', tw);
      }
      if (arrivalAt && map.getLayer && map.getLayer('arrival-ring')) {
        const el = (Date.now() - arrivalAt) / ARRIVAL_MS;
        if (el >= 1) {
          arrivalAt = 0;
          map.getSource('arrival').setData({ type:'FeatureCollection', features:[] });
        } else {
          map.setPaintProperty('arrival-ring', 'circle-radius', 8 + el * 62);
          map.setPaintProperty('arrival-ring', 'circle-stroke-opacity', 0.9 * (1 - el));
        }
      }
    } catch(e){}
    requestAnimationFrame(pulse);
  })();

  map.on('style.load', () => {
    try { map.setProjection && map.setProjection(TOKEN ? 'globe' : { type:'globe' }); } catch(e){}
    cartoonize();
    setAtmosphere();
    addArcs();
    addDots();
  });

  map.on('load', () => { addDots(); playIntro(); fixSize(); });

  // Mobile Safari/Chrome hand the iframe its real width AFTER the map inits,
  // leaving the canvas narrow with a white gap on the side. Force the canvas to
  // match its container on load, on resize/rotate, and a few beats later.
  function fixSize() { try { map.resize(); } catch (e) {} }
  window.addEventListener('resize', fixSize);
  window.addEventListener('orientationchange', () => setTimeout(fixSize, 250));
  [120, 400, 900, 1600].forEach((ms) => setTimeout(fixSize, ms));

  // Tap "View dream →" → tell the host app to open the dream post.
  // Android: WebView bridge. Web: iframe → parent postMessage (same-origin).
  window.openDream = (id) => {
    try {
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type:'openDream', id }));
      else if (window.parent && window.parent !== window) window.parent.postMessage({ type:'openDream', id }, '*');
    } catch(e){}
  };

  // ── host → map data updates ───────────────────────────────────────────
  // Replace every dot and arc in place. The host calls this on refresh; the
  // viewer keeps their pan, zoom and tilt because the page never reloads.
  window.setDreams = (nextPts, nextArcs) => {
    try {
      if (Array.isArray(nextPts)) pts = nextPts;
      if (Array.isArray(nextArcs)) arcs = nextArcs;
      const src = map.getSource && map.getSource('dreams');
      if (src) src.setData({ type:'FeatureCollection', features: dotFeatures() });
      else addDots();            // style still loading — the load handler picks up the new pts
      const asrc = map.getSource && map.getSource('arcs');
      if (asrc) asrc.setData(arcFeatures());
      else addArcs();            // first arcs of the session
    } catch(e){}
  };

  // One dream just landed. Append it and ring it, leaving everything else be.
  window.addDream = (d) => {
    try {
      if (!d || d.lat == null || d.lng == null) return;
      if (d.id && pts.some(p => p.id === d.id)) return;   // already plotted
      pts = pts.concat([d]);
      const src = map.getSource && map.getSource('dreams');
      if (!src) return;
      src.setData({ type:'FeatureCollection', features: dotFeatures() });
      map.getSource('arrival').setData({ type:'FeatureCollection', features:[
        { type:'Feature', properties:{}, geometry:{ type:'Point', coordinates:[d.lng, d.lat] } } ] });
      arrivalAt = Date.now();
    } catch(e){}
  };

  window.zoomIn    = () => map.zoomIn();
  window.zoomOut   = () => map.zoomOut();
  window.resetView = () => { try { map.fitBounds(INDIA, { ...FIT, duration:1600 }); } catch(e){} };
  window.flyToMe   = () => { if (focus) map.flyTo({ center:[focus.lng, focus.lat], zoom:12.5, pitch:45, duration:2200 }); else window.resetView(); };
</script>
</body></html>`;
