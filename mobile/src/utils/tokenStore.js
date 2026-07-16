// ─────────────────────────────────────────────────────────────────────────
//  Access-token storage.
//  Prefers expo-secure-store (encrypted Keychain/Keystore); falls back to
//  AsyncStorage when the SecureStore native module isn't in the build yet
//  (so it keeps working before the next `eas build`). Probed safely with
//  requireOptionalNativeModule so it never throws / trips the redbox.
// ─────────────────────────────────────────────────────────────────────────
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearDataCache } from './dataCache';

const KEY = 'accessToken';

function secureStore() {
  try {
    const core = require('expo-modules-core');
    const linked = core.requireOptionalNativeModule
      ? core.requireOptionalNativeModule('ExpoSecureStore')
      : null;
    if (!linked) return null;
    return require('expo-secure-store');
  } catch (_) {
    return null;
  }
}

export async function getToken() {
  const ss = secureStore();
  if (ss) { try { const v = await ss.getItemAsync(KEY); if (v != null) return v; } catch (_) {} }
  return AsyncStorage.getItem(KEY);
}

export async function setToken(token) {
  if (!token) return;
  const ss = secureStore();
  if (ss) { try { await ss.setItemAsync(KEY, token); return; } catch (_) {} }
  return AsyncStorage.setItem(KEY, token);
}

export async function clearToken() {
  const ss = secureStore();
  if (ss) { try { await ss.deleteItemAsync(KEY); } catch (_) {} }
  try { await AsyncStorage.removeItem(KEY); } catch (_) {} // also clear any legacy copy
  try { await clearDataCache(); } catch (_) {} // cached screens belong to this account
}
