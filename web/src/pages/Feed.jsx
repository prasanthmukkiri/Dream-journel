import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Search as SearchIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { readCache, writeCache, cacheAge } from '../utils/dataCache';
import DreamCard from '../components/DreamCard.jsx';
import TopShowcase from '../components/TopShowcase.jsx';

// How long a cached feed is served instantly before we quietly re-fetch. Keeps
// navigating back snappy without re-churning the "For You" feed on every hop.
const FEED_TTL = 90_000;

// Two tabs only: Feed (personalized "For You" recommendations, default) and Top
// (the curated Top-Dreams showcase). Kept in sync with the Android feed.
const SORTS = [['foryou', 'Feed'], ['top', 'Top']];

export default function Feed() {
  const navigate = useNavigate();
  const [sort, setSort] = useState('foryou');
  const [posts, setPosts] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [cold, setCold] = useState(false); // For You cold-start (still learning taste)
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const sentinel = useRef(null);
  const loadedSort = useRef(null); // guards against a double initial load (React StrictMode / re-mounts)

  const load = useCallback(async (s, { background = false } = {}) => {
    setError(false);
    // On a background refresh keep the current posts on screen (no skeleton flash).
    if (!background) { setLoading(true); setPosts([]); setCursor(null); setHasMore(false); setCold(false); }
    if (s === 'top') { setLoading(false); return; } // Top tab is the curated showcase only
    try {
      if (s === 'foryou') {
        const d = await api.forYou();
        const posts = d.posts || [];
        setPosts(posts); setHasMore(!!d.hasMore); setCold(!!d.cold);
        writeCache(`feed:${s}`, { posts, cursor: null, hasMore: !!d.hasMore, cold: !!d.cold });
      } else {
        const d = await api.feed(s, 0);
        const posts = d.posts || [];
        setPosts(posts); setCursor(d.nextCursor); setHasMore(!!d.nextCursor);
        writeCache(`feed:${s}`, { posts, cursor: d.nextCursor, hasMore: !!d.nextCursor, cold: false });
      }
    } catch { if (!background) setError(true); } // a failed background refresh keeps the cached feed
    finally { setLoading(false); }
  }, []);

  // Load once per sort. On re-mount (navigating back to the feed) we hydrate
  // instantly from the cached first page — no skeleton — and only re-fetch in
  // the background once it's gone stale. For You marks dreams "seen" server-side,
  // so this also avoids churning the feed on every hop; the ref keeps the initial
  // fetch idempotent against a double-fire (StrictMode / quick re-mount).
  useEffect(() => {
    if (loadedSort.current === sort) return;
    loadedSort.current = sort;
    const cached = sort !== 'top' ? readCache(`feed:${sort}`) : null;
    if (cached) {
      setPosts(cached.posts || []); setCursor(cached.cursor ?? null);
      setHasMore(!!cached.hasMore); setCold(!!cached.cold); setLoading(false);
      if (cacheAge(`feed:${sort}`) > FEED_TTL) load(sort, { background: true });
    } else {
      load(sort);
    }
  }, [sort, load]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    if (sort !== 'foryou' && cursor == null) return;
    setLoadingMore(true);
    try {
      if (sort === 'foryou') {
        // For You paginates by re-fetching: the server marks shown dreams seen and
        // returns the next batch, recycling the catalogue once you've seen it all
        // so the feed never dead-ends. Each page is already distinct from the last,
        // so append it directly (deduping only within the batch); a dream may
        // re-surface a full cycle later, which the composite key handles.
        const d = await api.forYou();
        setPosts((p) => {
          const seen = new Set();
          const batch = (d.posts || []).filter((x) => !seen.has(x.id) && seen.add(x.id));
          return [...p, ...batch];
        });
        setHasMore(!!d.hasMore);
      } else {
        const d = await api.feed(sort, cursor);
        setPosts((p) => [...p, ...(d.posts || [])]);
        setCursor(d.nextCursor); setHasMore(!!d.nextCursor);
      }
    } catch { setHasMore(false); }
    finally { setLoadingMore(false); }
  }, [sort, cursor, hasMore, loadingMore]);

  useEffect(() => {
    if (!hasMore) return;
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => { if (entries[0].isIntersecting) loadMore(); }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loadMore]);

  return (
    <div className="feed">
      <div className="feed-head">
        <h1 className="page-title">Dream Feed</h1>
        <div className="sorts">
          {SORTS.map(([k, label]) => (
            <button key={k} className={'sort' + (sort === k ? ' active' : '')} onClick={() => setSort(k)}>{label}</button>
          ))}
          <button className="feed-search-btn" title="Search dreams & people" onClick={() => navigate('/search')}><SearchIcon size={15} strokeWidth={2.2} /></button>
        </div>
      </div>

      {sort === 'top' ? (
        <TopShowcase />
      ) : loading ? (
        <div className="state"><div className="spinner" /><div>Loading dreams…</div></div>
      ) : error ? (
        <div className="state"><div style={{ fontSize: 34 }}>😴</div><div>Couldn’t load the feed.</div><button className="btn" onClick={() => load(sort)}>Retry</button></div>
      ) : posts.length === 0 ? (
        <div className="feed-empty">
          <div className="feed-empty-moon">🌙</div>
          <h2 className="feed-empty-title">The night is young.</h2>
          <p className="feed-empty-sub">No dreams here yet. Record your first — watch it come to life with AI, and find the dreamers who share it.</p>
          <button className="btn btn-primary btn-lg" onClick={() => navigate('/create')}>🎙 Record your first dream</button>
        </div>
      ) : (
        <>
          {sort === 'foryou' && cold ? (
            <div className="foryou-note">✨ Fresh dreams picked for you — keep exploring and this feed learns what you love.</div>
          ) : null}
          <div className="feed-list">
            {posts.map((p, i) => <DreamCard key={`${p.id}:${i}`} post={p} />)}
          </div>
          {hasMore ? <div ref={sentinel} className="feed-sentinel">{loadingMore ? <span className="spinner" /> : null}</div> : null}
        </>
      )}
    </div>
  );
}
