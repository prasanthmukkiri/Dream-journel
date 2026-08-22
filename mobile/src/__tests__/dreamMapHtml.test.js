// The map runs as a self-contained HTML page inside a WebView, so the only way
// to test it is to build the page and execute its inline script — here against
// a stubbed GL library that records what lands in each GeoJSON source.
import vm from 'vm';
import { buildDreamMapHTML, jsonForScript } from '../utils/dreamMapHtml';

const bootMap = (opts) => {
  const sources = {}, layers = {}, handlers = {};
  const map = {
    on: (ev, a, b) => { (handlers[ev] = handlers[ev] || []).push(b || a); },
    addSource: (id, cfg) => { sources[id] = { data: cfg.data, setData(d) { this.data = d; } }; },
    getSource: (id) => sources[id],
    addLayer: (cfg) => { layers[cfg.id] = cfg; },
    getLayer: (id) => layers[id],
    getContainer: () => ({ addEventListener() {} }),
    getCanvas: () => ({ style: {} }),
    setPaintProperty: () => {}, setProjection: () => {}, setFog: () => {},
    fitBounds: () => {}, flyTo: () => {}, zoomIn: () => {}, zoomOut: () => {}, resize: () => {},
  };
  const GL = function GLStub() {};
  GL.Map = () => map;
  GL.Popup = () => ({ setLngLat() { return this; }, setHTML() { return this; }, addTo() { return this; } });

  const ctx = {
    maplibregl: GL, mapboxgl: GL, console, Date, Math, JSON,
    setTimeout: () => 0, setInterval: () => 0, requestAnimationFrame: () => 0,
    document: { getElementById: () => ({ style: {} }), addEventListener() {} },
  };
  ctx.window = ctx;
  ctx.window.addEventListener = () => {};
  vm.createContext(ctx);

  const html = buildDreamMapHTML(opts);
  vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>\s*<\/body>/)[1], ctx);
  (handlers['style.load'] || []).forEach((h) => h());
  (handlers['load'] || []).forEach((h) => h());

  return {
    win: ctx.window,
    dots: () => sources.dreams.data.features.filter((f) => !f.properties.isFocus),
    focusDots: () => sources.dreams.data.features.filter((f) => f.properties.isFocus),
    arcs: () => sources.arcs?.data.features || [],
    arrivals: () => sources.arrival.data.features,
  };
};

const dream = (id, over = {}) => ({ id, lat: 17.4, lng: 78.4, label: 'dreamer', color: '#8b5cf6', ...over });

describe('dream map page', () => {
  it('plots the dreams it was built with, plus the viewer', () => {
    const m = bootMap({ points: [dream('d1')], arcs: [], focus: { lat: 1, lng: 2 }, token: '' });
    expect(m.dots()).toHaveLength(1);
    expect(m.focusDots()).toHaveLength(1);
  });

  it('setDreams swaps the data without losing the viewer marker', () => {
    const m = bootMap({ points: [dream('d1')], arcs: [], focus: { lat: 1, lng: 2 }, token: '' });
    m.win.setDreams([dream('d1'), dream('d2', { lat: 28.6, lng: 77.2 })], []);
    expect(m.dots()).toHaveLength(2);
    expect(m.focusDots()).toHaveLength(1);
  });

  it('setDreams draws and clears match arcs', () => {
    const m = bootMap({ points: [], arcs: [], focus: null, token: '' });
    m.win.setDreams([], [{ s_lat: 17.4, s_lng: 78.4, e_lat: 28.6, e_lng: 77.2 }]);
    expect(m.arcs()).toHaveLength(1);
    expect(m.arcs()[0].geometry.coordinates.length).toBeGreaterThan(2);  // curved, not a straight segment
    m.win.setDreams([], []);
    expect(m.arcs()).toHaveLength(0);
  });

  it('addDream appends one live dot and rings it', () => {
    const m = bootMap({ points: [dream('d1')], arcs: [], focus: null, token: '' });
    m.win.addDream(dream('d2', { lat: 51.5, lng: -0.12 }));
    expect(m.dots()).toHaveLength(2);
    expect(m.arrivals()).toHaveLength(1);
  });

  it('addDream ignores a dream it is already showing', () => {
    const m = bootMap({ points: [dream('d1')], arcs: [], focus: null, token: '' });
    m.win.addDream(dream('d1'));
    expect(m.dots()).toHaveLength(1);
  });

  it('addDream ignores a dream with no location', () => {
    const m = bootMap({ points: [], arcs: [], focus: null, token: '' });
    m.win.addDream({ id: 'd9', lat: null, lng: null });
    expect(m.dots()).toHaveLength(0);
  });
});

describe('jsonForScript', () => {
  it('stops user text from breaking out of the script tag', () => {
    const title = '</script><img src=x onerror=alert(1)>';
    expect(jsonForScript([{ title }])).not.toContain('</script>');
    expect(JSON.parse(jsonForScript([{ title }]))[0].title).toBe(title);   // still round-trips
  });

  it('keeps a hostile dream title from adding script tags to the page', () => {
    const html = buildDreamMapHTML({ points: [dream('d1', { title: '</script><script>bad()</script>' })], arcs: [], focus: null, token: '' });
    expect(html.split('<script').length).toBe(html.split('</script>').length);
  });
});
