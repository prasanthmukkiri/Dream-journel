// ─────────────────────────────────────────────────────────────────────────
//  Screen-data cache (stale-while-revalidate).
//  Screens render the last saved response instantly — even right after an
//  app restart — while a background fetch replaces it with fresh data.
//  A module-level Map gives zero-latency reads within a session; the
//  AsyncStorage copy survives restarts. Cleared on logout via clearToken()
//  so one account's data never shows under another.
// ─────────────────────────────────────────────────────────────────────────
import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'dataCache:';
const mem = new Map();

export async function readCache(key) {
  if (mem.has(key)) return mem.get(key);
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    if (raw == null) return undefined;
    const value = JSON.parse(raw);
    mem.set(key, value);
    return value;
  } catch (_) {
    return undefined;
  }
}

export function writeCache(key, value) {
  mem.set(key, value);
  AsyncStorage.setItem(PREFIX + key, JSON.stringify(value)).catch(() => {});
}

export async function clearDataCache() {
  mem.clear();
  try {
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(PREFIX)));
  } catch (_) {}
}
