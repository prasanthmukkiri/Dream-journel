import { useCallback, useEffect, useRef, useState } from 'react';
import { readCache, writeCache } from '../utils/dataCache';

// Stale-while-revalidate screen data.
//
//   const { data, loading, refreshing, error, refresh, setData } =
//     useCachedData(`feed:${sort}`, fetchFirstPage);
//
// `data` starts as the last cached value for `key` (instant, survives app
// restarts) and is replaced when `fetcher` resolves. `loading` is true only
// while there is neither a cached value nor a response — so skeletons show
// on the very first visit ever, not on every mount.
//
// Options: { autoFetch: false } skips the fetch on mount/key change — for
// screens that drive their own refresh (e.g. via useFocusEffect(refresh)).
//
// `refresh(viaPull)` re-runs the fetcher (viaPull=true drives RefreshControl's
// `refreshing` instead of `loading`). `setData(valueOrUpdater)` works like a
// state setter but mirrors the result into the cache, so local mutations
// (deletes, votes) survive a restart too.
export default function useCachedData(key, fetcher, { autoFetch = true } = {}) {
  const [data, setDataState] = useState(undefined);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);

  // Latest key/fetcher without re-creating callbacks (screens pass inline fns).
  const keyRef = useRef(key);
  keyRef.current = key;
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const setData = useCallback((updater) => {
    setDataState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (next !== undefined) writeCache(keyRef.current, next);
      return next;
    });
  }, []);

  const refresh = useCallback(async (viaPull = false) => {
    const k = keyRef.current;
    if (viaPull) setRefreshing(true);
    setError(false);
    try {
      const fresh = await fetcherRef.current();
      if (fresh !== undefined) writeCache(k, fresh);
      if (keyRef.current === k) setDataState(fresh); // drop responses for an old key
    } catch (_) {
      if (keyRef.current === k) setError(true); // keep showing cached data
    } finally {
      if (keyRef.current === k) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const k = key;
    setDataState(undefined);
    setLoading(true);
    setError(false);
    (async () => {
      const cached = await readCache(k);
      if (cancelled || keyRef.current !== k) return;
      if (cached !== undefined) {
        // Hydrate unless the fresh response already landed.
        setDataState((prev) => (prev === undefined ? cached : prev));
        setLoading(false);
      }
    })();
    if (autoFetch) refresh();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { data, loading, refreshing, error, refresh, setData };
}
