import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Search as SearchIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import DreamCard from '../components/DreamCard.jsx';
import TopShowcase from '../components/TopShowcase.jsx';

// Matches the Android feed exactly: Hot · New · Top.
const SORTS = [['hot', 'Hot'], ['new', 'New'], ['top', 'Top']];

export default function Feed() {
  const navigate = useNavigate();
  const [sort, setSort] = useState('hot');
  const [posts, setPosts] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const sentinel = useRef(null);

  const load = useCallback(async (s) => {
    setLoading(true); setError(false); setPosts([]); setCursor(null); setHasMore(false);
    if (s === 'top') { setLoading(false); return; } // Top tab is the curated showcase only
    try {
      const d = await api.feed(s, 0);
      setPosts(d.posts || []); setCursor(d.nextCursor); setHasMore(!!d.nextCursor);
    } catch { setError(true); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(sort); }, [sort, load]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore || cursor == null) return;
    setLoadingMore(true);
    try {
      const d = await api.feed(sort, cursor);
      setPosts((p) => [...p, ...(d.posts || [])]);
      setCursor(d.nextCursor); setHasMore(!!d.nextCursor);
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
        <div className="state"><div style={{ fontSize: 34 }}>🌙</div><div>No dreams yet.</div></div>
      ) : (
        <>
          <div className="feed-list">
            {posts.map((p) => <DreamCard key={p.id} post={p} />)}
          </div>
          {hasMore ? <div ref={sentinel} className="feed-sentinel">{loadingMore ? <span className="spinner" /> : null}</div> : null}
        </>
      )}
    </div>
  );
}
