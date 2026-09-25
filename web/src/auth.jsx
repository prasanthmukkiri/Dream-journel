import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken, clearToken, getStoredUser, setStoredUser } from './lib/api';
import { getSocket, disconnectSocket } from './lib/socket';
import { setAdminToken, setStoredAdmin } from './admin/adminApi';
import { clearCache } from './utils/dataCache';
import { ensureWebPush } from './lib/webPush';

// Exported for src/staticFrames.jsx, which renders pages at build time.
export const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(getStoredUser());
  // No stored token = nothing to check: ready on the very first render, so a
  // guest's prerendered page goes straight to the app without a splash.
  const [ready, setReady] = useState(() => !getToken());

  useEffect(() => {
    if (!getToken()) { setReady(true); return; }
    getSocket(); // establish realtime connection for logged-in users
    api.me()
      .then((d) => { if (d.user) { setUser(d.user); setStoredUser(d.user); } })
      .catch((e) => { if (e.status === 401) { clearToken(); setUser(null); } })
      .finally(() => setReady(true));
  }, []);

  // Keep this browser subscribed to web push while someone's signed in. Silent —
  // it only (re)registers if they've already granted notification permission, so
  // returning users' endpoints stay fresh without ever prompting on load.
  useEffect(() => { if (user?.id) ensureWebPush(); }, [user?.id]);

  // A refresh failure (expired/invalid session) forces a clean logout everywhere.
  useEffect(() => {
    const onForcedLogout = () => { disconnectSocket(); clearCache(); setStoredUser(null); setUser(null); };
    window.addEventListener('echo:logout', onForcedLogout);
    return () => window.removeEventListener('echo:logout', onForcedLogout);
  }, []);

  const login = async (email, password, totpCode, adminOtp) => {
    const d = await api.login(email, password, totpCode, adminOtp);
    // Admin second factor — server asks for a code before issuing a token.
    if (d.twoFactorRequired) return { twoFactorRequired: true };
    if (d.adminOtpRequired) return { adminOtpRequired: true, email: d.email, devOtp: d.devOtp };
    // Admins / staff sign in on the same screen; route them to the admin panel.
    if (d.isAdmin && d.accessToken) {
      setAdminToken(d.accessToken);
      setStoredAdmin(d.admin);
      return { isAdmin: true, admin: d.admin };
    }
    if (d.accessToken) setToken(d.accessToken);
    if (d.user) { setUser(d.user); setStoredUser(d.user); }
    getSocket();
    return d;
  };

  const register = async (data) => {
    const d = await api.register(data);
    if (d.accessToken) setToken(d.accessToken);
    if (d.user) { setUser(d.user); setStoredUser(d.user); }
    return d;
  };

  // Mobile → web coin checkout: exchange the one-time token for a session, then
  // hydrate the full profile so the completion gate (dob/sex/country) is correct.
  const handoffLogin = async (token) => {
    const d = await api.handoffExchange(token);
    if (d.accessToken) setToken(d.accessToken);
    let u = d.user;
    try { const me = await api.me(); if (me.user) u = me.user; } catch (_) {}
    if (u) { setUser(u); setStoredUser(u); }
    getSocket();
    return u;
  };

  const loginWithGoogle = async (idToken) => {
    const d = await api.loginGoogle(idToken);
    if (d.accessToken) setToken(d.accessToken);
    if (d.user) { setUser(d.user); setStoredUser(d.user); }
    getSocket();
    return d;
  };

  const loginWithPhone = async (phone, otp) => {
    const d = await api.verifyPhoneOtp(phone, otp);
    if (d.accessToken) setToken(d.accessToken);
    if (d.user) { setUser(d.user); setStoredUser(d.user); }
    getSocket();
    return d;
  };

  const logout = () => {
    api.logout().catch(() => {}); // clear the server refresh cookie too
    disconnectSocket(); clearCache(); clearToken(); setStoredUser(null); setUser(null);
  };

  return <AuthCtx.Provider value={{ user, setUser, ready, login, register, loginWithGoogle, loginWithPhone, handoffLogin, logout }}>{children}</AuthCtx.Provider>;
}
