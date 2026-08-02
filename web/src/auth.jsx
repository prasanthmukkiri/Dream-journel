import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken, clearToken, getStoredUser, setStoredUser } from './lib/api';
import { getSocket, disconnectSocket } from './lib/socket';
import { setAdminToken, setStoredAdmin } from './admin/adminApi';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(getStoredUser());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!getToken()) { setReady(true); return; }
    getSocket(); // establish realtime connection for logged-in users
    api.me()
      .then((d) => { if (d.user) { setUser(d.user); setStoredUser(d.user); } })
      .catch((e) => { if (e.status === 401) { clearToken(); setUser(null); } })
      .finally(() => setReady(true));
  }, []);

  // A refresh failure (expired/invalid session) forces a clean logout everywhere.
  useEffect(() => {
    const onForcedLogout = () => { disconnectSocket(); setStoredUser(null); setUser(null); };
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
    disconnectSocket(); clearToken(); setStoredUser(null); setUser(null);
  };

  return <AuthCtx.Provider value={{ user, setUser, ready, login, register, loginWithGoogle, loginWithPhone, logout }}>{children}</AuthCtx.Provider>;
}
