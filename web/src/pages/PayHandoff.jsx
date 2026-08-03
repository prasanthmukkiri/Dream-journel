import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth.jsx';

// Bridge page for the mobile → web coin checkout. The Android app opens
// /pay?ho=<one-time-token>&pack=<id>; we exchange the token for a web session and
// drop the user straight onto the coin store (auto-opening the pack they tapped),
// so paying with Razorpay never asks them to sign in again.
export default function PayHandoff() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { handoffLogin } = useAuth();
  const [err, setErr] = useState('');
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const token = params.get('ho');
    const pack = params.get('pack');
    if (!token) { navigate('/login', { replace: true }); return; }
    handoffLogin(token)
      .then((u) => {
        if (!u) { navigate('/login', { replace: true }); return; }
        navigate(pack ? `/coins?pack=${encodeURIComponent(pack)}` : '/coins', { replace: true });
      })
      .catch((e) => setErr(e?.message || 'This checkout link has expired. Please try again from the app.'));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="full-center" style={{ flexDirection: 'column', gap: 14, textAlign: 'center', padding: 24 }}>
      {err ? (
        <>
          <div style={{ fontSize: 15, maxWidth: 320 }}>{err}</div>
          <button className="btn btn-primary" onClick={() => navigate('/login', { replace: true })}>Go to login</button>
        </>
      ) : (
        <>
          <div className="spinner" />
          <div className="dim" style={{ fontSize: 14 }}>Opening secure checkout…</div>
        </>
      )}
    </div>
  );
}
