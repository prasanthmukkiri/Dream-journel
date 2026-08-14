import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../auth.jsx';
import { buildDreamMapHTML } from '../lib/dreamMapHtml';

// Mapbox public token (pk.*) — paste yours in web/.env as VITE_MAPBOX_TOKEN.
// Without it the map falls back to keyless raster tiles (still works).
const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN || '';

const colorFor = (d) => {
  const m = `${d.emotion || ''} ${d.mood || ''}`.toLowerCase();
  if (['scary', 'nightmare', 'fear', 'anx'].some((k) => m.includes(k))) return '#ec4899';
  if (['happy', 'euphoric', 'joy', 'excit', 'peace', 'lucid'].some((k) => m.includes(k))) return '#22d3ee';
  return '#8b5cf6';
};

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
  const { user } = useAuth();
  const [html, setHtml] = useState(null);
  const [count, setCount] = useState(0);
  const [arcCount, setArcCount] = useState(0);
  const frameRef = useRef(null);
  const dmapRef = useRef(null);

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

  useEffect(() => {
    let alive = true;
    (async () => {
      const [focus, data] = await Promise.all([
        // Guests just get the global view — never prompt a logged-out visitor for location.
        user ? getFocus() : Promise.resolve(null),
        api.dreamMap().catch(() => ({ dreams: [], arcs: [] })),
      ]);
      if (!alive) return;
      const dreams = (data.dreams || []).filter((d) => d.lat != null && d.lng != null);
      const points = dreams.map((d) => ({
        id: d.id, lat: d.lat, lng: d.lng, label: d.username || 'dreamer', title: d.title,
        mood: d.mood, mine: !!d.mine, color: colorFor(d),
      }));
      setCount(points.length);
      setArcCount((data.arcs || []).length);
      setHtml(buildDreamMapHTML({ points, arcs: data.arcs || [], focus, token: MAPBOX_TOKEN }));
    })();
    return () => { alive = false; };
  }, [user]);

  // srcDoc iframes are same-origin → call the template's window fns directly.
  const ctl = (fn) => () => { try { frameRef.current.contentWindow[fn](); } catch { /* map still booting */ } };

  return (
    <div className="dmap" ref={dmapRef}>
      <div className="dmap-pill"><span className="dmap-live" /> LIVE · {count} dream{count === 1 ? '' : 's'} · {arcCount} match link{arcCount === 1 ? '' : 's'} · 48h</div>

      <div className="dmap-controls">
        <button onClick={ctl('zoomIn')} title="Zoom in">＋</button>
        <button onClick={ctl('zoomOut')} title="Zoom out">－</button>
        {user ? <button onClick={ctl('flyToMe')} title="My location" className="cyan">◎</button> : null}
        <button onClick={ctl('resetView')} title="Globe view">🌐</button>
      </div>

      <div className="dmap-legend">
        <span><i style={{ background: '#22d3ee' }} /> Happy</span>
        <span><i style={{ background: '#8b5cf6' }} /> Neutral</span>
        <span><i style={{ background: '#ec4899' }} /> Intense</span>
        <span><i className="dmap-arc" /> Dream match</span>
      </div>

      {!html ? (
        <div className="state" style={{ position: 'absolute', inset: 0 }}><div className="spinner" /><div>Loading dream globe…</div></div>
      ) : (
        <iframe ref={frameRef} className="dmap-frame" title="Dream Map" srcDoc={html} />
      )}

      {!MAPBOX_TOKEN ? (
        <div className="dmap-note">Using the free fallback map — add <code>VITE_MAPBOX_TOKEN</code> in <code>web/.env</code> for the full Mapbox globe.</div>
      ) : null}
    </div>
  );
}
