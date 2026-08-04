// Lightweight in-memory cache for stale-while-revalidate screen data.
//
// It lives for the SPA session — it survives route navigation (Feed → Profile →
// Feed) and is cleared only on a full page reload. That's exactly what makes
// jumping between sections instant instead of re-fetching + showing a skeleton
// every single time. Mirrors the mobile app's dataCache/useCachedData idea.
//
//   writeCache('feed:foryou', { posts, cursor });   // after a fetch
//   const cached = readCache('feed:foryou');         // undefined if never set
//   if (cacheAge('feed:foryou') > 90_000) refresh(); // revalidate when stale
const store = new Map(); // key -> { value, at }

export function writeCache(key, value) {
  if (value === undefined) return;
  store.set(key, { value, at: Date.now() });
}

export function readCache(key) {
  const e = store.get(key);
  return e ? e.value : undefined;
}

// Milliseconds since this key was last written (Infinity if never).
export function cacheAge(key) {
  const e = store.get(key);
  return e ? Date.now() - e.at : Infinity;
}

// Drop one key, or everything (e.g. on logout).
export function clearCache(key) {
  if (key === undefined) store.clear();
  else store.delete(key);
}
