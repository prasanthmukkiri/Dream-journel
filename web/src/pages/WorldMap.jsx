import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../auth.jsx';
import { buildDreamMapHTML } from '../lib/dreamMapHtml';
import { onSocket } from '../lib/socket';

// Mapbox public token (pk.*) — paste yours in web/.env as VITE_MAPBOX_TOKEN.
// Without it the map falls back to keyless raster tiles (still works).
const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN || '';

// A map left open in a background tab goes stale. Coming back to it after this
// long refetches the dots quietly, without reloading the globe.
const REFRESH_AFTER_MS = 30 * 1000;

const colorFor = (d) => {
  const m = `${d.emotion || ''} ${d.mood || ''}`.toLowerCase();
  if (['scary', 'nightmare', 'fear', 'anx'].some((k) => m.includes(k))) return '#ec4899';
  if (['happy', 'euphoric', 'joy', 'excit', 'peace', 'lucid'].some((k) => m.includes(k))) return '#22d3ee';
  return '#8b5cf6';
};

// Only REAL dreams posted with a location appear on the map — no mock dots.
const shape = (data) => (data.dreams || [])
  .filter((d) => d.lat != null && d.lng != null)
  .map((d) => ({
    id: d.id, lat: d.lat, lng: d.lng, label: d.username || 'dreamer', title: d.title,
    mood: d.mood, mine: !!d.mine, color: colorFor(d),
  }));

// Browser geolocation, silent + fast (never blocks the map).
const getFocus = () => new Promise((resolve) => {
  if (!navigator.geolocation) return resolve(null);
  const t = setTimeout(() => resolve(null), 4000);
  navigator.geolocation.getCurrentPosition(
    (p) => { clearTimeout(t); resolve({ lat: p.coords.latitude, lng: p.coords.longitude }); },
    () => { clearTimeout(t); resolve(null); },
    { enableHighAccuracy: false, timeout: 3500, maximumAge: 300000 }
  );
});

export default function WorldMap() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [html, setHtml] = useState(null);
  const [count, setCount] = useState(0);
  const [arcCount, setArcCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const frameRef = useRef(null);
  const dmapRef = useRef(null);
  const focusRef = useRef(null);      // browser location — asked for once
  const lastLoadRef = useRef(0);
  const busyRef = useRef(false);
  const aliveRef = useRef(true);
  const ptsRef = useRef([]);          // what is currently plotted, mirrored from the map

  // "View dream →" tapped inside the map iframe → open the post.
  useEffect(() => {
    const onMsg = (e) => { if (e.data?.type === 'openDream' && e.data.id) navigate(`/dream/${e.data.id}`); };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [navigate]);

  // Mobile viewport fix: iOS Safari + the app's #root{zoom} + position:fixed make
  // CSS viewport-height calcs unreliable (a grey gap appears under the map). Measure
  // the real on-screen geometry and set the map height in pixels so it fills exactly
  // from its top down to the bottom tab bar — no gap, on any browser.
  useEffect(() => {
    const fit = () => {
      const el = dmapRef.current;
      if (!el) return;
      const zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--zoom')) || 1;
      const tab = document.querySelector('.tabbar');
      const tabH = tab && getComputedStyle(tab).display !== 'none' ? tab.getBoundingClientRect().height : 0;
      const top = el.getBoundingClientRect().top;
      const rendered = Math.max(120, window.innerHeight - top - tabH);
      el.style.height = `${rendered / zoom}px`; // CSS height, undoing the root zoom
      // Nudge the inner map to repaint at the new size (in case its canvas
      // initialised before the iframe reached its final height).
      setTimeout(() => { try { frameRef.current?.contentWindow?.fixSize?.(); } catch (_) {} }, 60);
    };
    fit();
    requestAnimationFrame(fit);
    window.addEventListener('resize', fit);
    const onOri = () => setTimeout(fit, 200);
    window.addEventListener('orientationchange', onOri);
    return () => { window.removeEventListener('resize', fit); window.removeEventListener('orientationchange', onOri); };
  }, []);

  const load = useCallback(async ({ initial = false } = {}) => {
    if (busyRef.current) return;
    busyRef.current = true;
    if (!initial) setRefreshing(true);
    try {
      let focus = focusRef.current;
      let data;
      if (initial) {
        const [f, d] = await Promise.all([
          // Guests just get the global view — never prompt a logged-out visitor for location.
          user ? getFocus() : Promise.resolve(null),
          api.dreamMap().catch(() => ({ dreams: [], arcs: [] })),
        ]);
        focus = f;
        focusRef.current = f;
        data = d;
      } else {
        // A refresh that fails leaves the globe as it was — a slightly stale map
        // beats an error over something the visitor is already looking at.
        data = await api.dreamMap().catch(() => null);
        if (!data) return;
      }
      if (!aliveRef.current) return;
      const points = shape(data);
      const arcs = data.arcs || [];
      ptsRef.current = points;
      setCount(points.length);
      setArcCount(arcs.length);
      lastLoadRef.current = Date.now();
      if (initial) {
        setHtml(buildDreamMapHTML({ points, arcs, focus, token: MAPBOX_TOKEN }));
      } else {
        // srcDoc iframe is same-origin → hand the running map its new data, so
        // the visitor keeps the view they had panned to.
        try { frameRef.current?.contentWindow?.setDreams?.(points, arcs); } catch { /* still booting */ }
      }
    } finally {
      busyRef.current = false;
      setRefreshing(false);
    }
  }, [user]);

  useEffect(() => {
    aliveRef.current = true;
    load({ initial: true });
    return () => { aliveRef.current = false; };
  }, [load]);

  // A dream published anywhere in the world lands on the globe as it happens,
  // with no refetch: the server sends the one new dot, already checked against
  // the same visibility rules the map query uses. (Signed-in visitors only —
  // the socket needs a token — so guests rely on the refresh paths above.)
  useEffect(() => onSocket('dream:pin', (d) => {
    if (!d || d.lat == null || d.lng == null) return;
    if (ptsRef.current.some((p) => p.id === d.id)) return;      // already plotted
    const pt = {
      id: d.id, lat: d.lat, lng: d.lng, label: d.username || 'dreamer', title: d.title,
      mood: d.mood, mine: !!(user?.username && d.username === user.username), color: colorFor(d),
    };
    ptsRef.current = ptsRef.current.concat([pt]);
    setCount(ptsRef.current.length);
    try { frameRef.current?.contentWindow?.addDream?.(pt); } catch { /* still booting */ }
  }), [user]);

  // Clicking Map in the tab bar while already on the map pushes a new history
  // entry without remounting the page, so a changed key is the visitor asking
  // for fresh dots. Skips the staleness window — the click is explicit.
  const navKeyRef = useRef(location.key);
  useEffect(() => {
    if (location.key === navKeyRef.current) return;         // same entry, nothing pressed
    navKeyRef.current = location.key;
    load();
  }, [location.key, load]);

  // Returning to a tab that has been sitting in the background.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (!lastLoadRef.current) return;                        // first load still running
      if (Date.now() - lastLoadRef.current < REFRESH_AFTER_MS) return;
      load();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [load]);

  // srcDoc iframes are same-origin → call the template's window fns directly.
  const ctl = (fn) => () => { try { frameRef.current.contentWindow[fn](); } catch { /* map still booting */ } };

  // One source of truth: the empty card, the controls and the colour legend all
  // key off this, so they can never disagree about whether the map has anything
  // on it.
  const showEmpty = !!html && !refreshing && count === 0;

  return (
    <div className="dmap" ref={dmapRef}>
      <div className="dmap-pill"><span className={`dmap-live${refreshing ? ' busy' : ''}`} /> LIVE · {count} dream{count === 1 ? '' : 's'} · {arcCount} match link{arcCount === 1 ? '' : 's'} · 48h</div>

      {/* Controls and legend are hidden while the empty card is up — they sit at
          the same height and drew over it on narrow screens, and with nothing
          on the map there is nothing to zoom to and no dot colours to explain.
          Mirrors WorldMapScreen. */}
      {!showEmpty ? (
        <div className="dmap-controls">
          <button onClick={ctl('zoomIn')} title="Zoom in">＋</button>
          <button onClick={ctl('zoomOut')} title="Zoom out">－</button>
          {user ? <button onClick={ctl('flyToMe')} title="My location" className="cyan">◎</button> : null}
          <button onClick={ctl('resetView')} title="Globe view">🌐</button>
        </div>
      ) : null}

      {!showEmpty ? (
        <div className="dmap-legend">
          <span><i style={{ background: '#22d3ee' }} /> Happy</span>
          <span><i style={{ background: '#8b5cf6' }} /> Neutral</span>
          <span><i style={{ background: '#ec4899' }} /> Intense</span>
          <span><i className="dmap-arc" /> Dream match</span>
        </div>
      ) : null}

      {!html ? (
        <div className="state" style={{ position: 'absolute', inset: 0 }}><div className="spinner" /><div>Loading dream globe…</div></div>
      ) : (
        <iframe
          ref={frameRef}
          className="dmap-frame"
          title="Dream Map"
          srcDoc={html}
          onLoad={() => {
            // A live pin can land between building the srcDoc and the frame
            // being ready to receive it. Push what we hold so the two agree.
            try { frameRef.current?.contentWindow?.setDreams?.(ptsRef.current); } catch { /* still booting */ }
          }}
        />
      )}

      {/* An empty map is the normal state at this hour, not a fault — it only
          ever holds the last 48 hours. Saying so, and offering the one action
          that fills it, beats leaving someone staring at bare geography
          wondering whether the feature is broken. Mirrors WorldMapScreen. */}
      {showEmpty ? (
        <div className="dmap-empty">
          <div className="dmap-empty-card">
            <h2>No dreams on the map yet</h2>
            <p>The map shows dreams from the last 48 hours. Record one with your location on and you’ll be the first light tonight.</p>
            <button className="btn btn-primary" onClick={() => navigate('/create')}>Record a dream</button>
          </div>
        </div>
      ) : null}

      {!MAPBOX_TOKEN ? (
        <div className="dmap-note">Using the free fallback map — add <code>VITE_MAPBOX_TOKEN</code> in <code>web/.env</code> for the full Mapbox globe.</div>
      ) : null}
    </div>
  );
}
