import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

// Top-level "Join Hallune" prompt. Shown whenever a guest taps a members-only
// action (like, save, comment, follow, …). Fired via promptJoin() so no
// component needs to thread callbacks — mirrors the app's other window-event
// modals (maintenance, forced logout).
export default function JoinModal() {
  const navigate = useNavigate();
  const [reason, setReason] = useState(null); // null = closed

  useEffect(() => {
    const onJoin = (e) => setReason(e.detail || 'do that');
    window.addEventListener('hallune:join', onJoin);
    return () => window.removeEventListener('hallune:join', onJoin);
  }, []);

  if (reason == null) return null;
  const close = () => setReason(null);
  const go = (path) => { close(); navigate(path); };

  return (
    <div className="join-modal-scrim" onClick={close}>
      <div className="join-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="join-modal-moon">🌙</div>
        <h2 className="join-modal-title">Join Hallune</h2>
        <p className="join-modal-sub">Create a free account to {reason} — and record your own dreams, watch them come to life with AI, and connect with people who dream like you.</p>
        <button className="btn btn-primary btn-block btn-lg" onClick={() => go('/register')}>Join Hallune</button>
        <button className="btn btn-block" style={{ marginTop: 10 }} onClick={() => go('/login')}>Log in</button>
        <button className="linklike join-modal-dismiss" onClick={close}>Not now</button>
      </div>
    </div>
  );
}
