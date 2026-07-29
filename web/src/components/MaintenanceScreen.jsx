import React, { useEffect, useRef, useState } from 'react';
import { API_BASE_URL } from '../lib/api';

// Full-screen "we're under maintenance" overlay. Activated by the global
// `hallune:maintenance` event that api.js fires whenever a content request comes
// back 503 { maintenance:true } (admin toggled maintenance / app-off). While
// active it polls the ungated /api/status probe and reloads the app the moment
// maintenance is lifted, so users don't have to know to refresh.
const DEFAULT_MSG = 'Hallune is undergoing maintenance. We’ll be back shortly.';

export default function MaintenanceScreen() {
  const [active, setActive] = useState(false);
  const [message, setMessage] = useState(DEFAULT_MSG);
  const [checking, setChecking] = useState(false);
  const pollRef = useRef(null);

  const check = async () => {
    setChecking(true);
    try {
      const r = await fetch(`${API_BASE_URL}/api/status`, { cache: 'no-store' });
      const d = await r.json().catch(() => ({}));
      if (!d.maintenance) { window.location.reload(); return; }
      if (d.message) setMessage(d.message);
    } catch { /* still down / offline — keep showing the screen */ }
    finally { setChecking(false); }
  };

  useEffect(() => {
    const onMaintenance = (e) => {
      setMessage(e.detail || DEFAULT_MSG);
      setActive(true);
    };
    window.addEventListener('hallune:maintenance', onMaintenance);
    return () => window.removeEventListener('hallune:maintenance', onMaintenance);
  }, []);

  useEffect(() => {
    if (!active) return;
    pollRef.current = setInterval(check, 15000); // auto-recover when maintenance lifts
    return () => clearInterval(pollRef.current);
  }, [active]);

  if (!active) return null;

  return (
    <div className="maint-overlay" role="alertdialog" aria-label="Under maintenance">
      <div className="maint-card">
        <div className="maint-icon">🌙</div>
        <h1 className="maint-title">We’ll be right back</h1>
        <p className="maint-msg">{message}</p>
        <button className="btn btn-primary btn-lg" onClick={check} disabled={checking}>
          {checking ? <span className="spinner" /> : 'Try again'}
        </button>
        <p className="maint-foot">This page will refresh automatically once we’re back.</p>
      </div>
    </div>
  );
}
