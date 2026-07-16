import React, { createContext, useContext, useEffect, useState } from 'react';
import { adminApi, getAdminToken, setAdminToken, setStoredAdmin, getStoredAdmin, clearAdmin } from './adminApi';

const Ctx = createContext(null);
export const useAdmin = () => useContext(Ctx);

export function AdminAuthProvider({ children }) {
  const [admin, setAdmin] = useState(getStoredAdmin());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!getAdminToken()) { setReady(true); return; }
    adminApi.me()
      .then((d) => { if (d.admin || d.id) { const a = d.admin || d; setAdmin(a); setStoredAdmin(a); } })
      .catch(() => { clearAdmin(); setAdmin(null); })
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    const onLogout = () => { setAdmin(null); };
    window.addEventListener('echo:admin-logout', onLogout);
    return () => window.removeEventListener('echo:admin-logout', onLogout);
  }, []);

  // Returns { twoFactorRequired } if TOTP is needed; otherwise signs in.
  const login = async (email, password, totpCode) => {
    const d = await adminApi.login(email.trim(), password, totpCode);
    if (d.twoFactorRequired) return { twoFactorRequired: true };
    if (!d.isAdmin || !d.accessToken) { const e = new Error('This account is not an admin.'); e.notAdmin = true; throw e; }
    setAdminToken(d.accessToken);
    setStoredAdmin(d.admin);
    setAdmin(d.admin);
    return d;
  };

  const logout = () => { clearAdmin(); setAdmin(null); };

  const isSuper = admin?.role === 'superadmin';

  return <Ctx.Provider value={{ admin, ready, isSuper, login, logout }}>{children}</Ctx.Provider>;
}
