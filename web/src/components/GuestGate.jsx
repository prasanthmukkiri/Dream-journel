import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';

// Shown when a logged-out guest opens a members-only route. Instead of a hard
// redirect to /login, we invite them in place and let them choose to join.
// The reason is tailored to the page they tried to open.
const REASONS = [
  ['/matches', 'see the dreamers who dream like you'],
  ['/messages', 'message other dreamers'],
  ['/notifications', 'get your notifications'],
  ['/saved', 'save dreams to revisit later'],
  ['/profile', 'have your own dream profile'],
  ['/create', 'record and bring your own dreams to life with AI'],
  ['/coins', 'get coins for AI dream art'],
  ['/settings', 'manage your account'],
  ['/search', 'search dreams and people'],
  ['/connections', 'connect with people who dreamt the same thing'],
  ['/top', 'explore the top dreams'],
];

export default function GuestGate() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const reason = (REASONS.find(([p]) => pathname.startsWith(p)) || [null, 'unlock this'])[1];

  return (
    <div className="guest-gate">
      <div className="guest-gate-moon">🌙</div>
      <h1 className="guest-gate-title">Join Hallune</h1>
      <p className="guest-gate-sub">
        Create a free account to {reason} — record your dreams, watch them come to life with AI,
        and find the people who dream like you.
      </p>
      <div className="guest-gate-actions">
        <button className="btn btn-primary btn-lg" onClick={() => navigate('/register')}>Join Hallune</button>
        <button className="btn btn-lg" onClick={() => navigate('/login')}>Log in</button>
      </div>
    </div>
  );
}
