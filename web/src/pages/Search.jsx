import React, { useEffect, useRef, useState } from 'react';
import { Search as SearchIcon } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import DreamCard from '../components/DreamCard.jsx';
import { fallbackAvatar } from '../utils/avatar';

export default function Search() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const [tab, setTab] = useState(params.get('tab') === 'dreams' ? 'dreams' : 'users'); // users | dreams
  const [users, setUsers] = useState([]);
  const [dreams, setDreams] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  // Bumped by Retry to re-run the search effect without touching the query text.
  const [retry, setRetry] = useState(0);
  const timer = useRef(null);

  useEffect(() => {
    const query = q.trim();
    if (timer.current) clearTimeout(timer.current);
    if (query.length < 1) { setUsers([]); setDreams([]); return; }
    timer.current = setTimeout(async () => {
      setLoading(true); setError(false);
      try {
        // Not swallowed per-call: "no results" and "the search failed" are very
        // different answers to give someone, and they used to look identical.
        const [u, d] = await Promise.all([api.searchUsers(query), api.searchDreams(query)]);
        setUsers(u.users || []);
        setDreams(d.posts || []);
      } catch { setError(true); setUsers([]); setDreams([]); }
      finally { setLoading(false); }
    }, 350);
    setParams(query ? { q: query } : {}, { replace: true });
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, retry]);

  const results = tab === 'users' ? users : dreams;

  return (
    <div className="searchp">
      <div className="editp-head">
        <button className="ep-back" onClick={() => navigate('/')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>Search</h1>
        <span style={{ width: 38 }} />
      </div>
      <input className="input" autoFocus placeholder="Search dreamers and dreams…" value={q} onChange={(e) => setQ(e.target.value)} />

      <div className="search-tabs">
        <button className={'sort' + (tab === 'users' ? ' active' : '')} onClick={() => setTab('users')}>People {users.length ? `(${users.length})` : ''}</button>
        <button className={'sort' + (tab === 'dreams' ? ' active' : '')} onClick={() => setTab('dreams')}>Dreams {dreams.length ? `(${dreams.length})` : ''}</button>
      </div>

      {loading ? (
        <div className="state"><div className="spinner" /></div>
      ) : q.trim().length < 1 ? (
        <div className="state"><div><SearchIcon size={40} strokeWidth={1.5} /></div><div className="dim">Find people who dream like you, or search dreams by symbol, mood or words.</div></div>
      ) : error ? (
        <div className="state"><div style={{ fontSize: 34 }}>😴</div><div>Couldn’t run that search.</div><button className="btn" onClick={() => setRetry((n) => n + 1)}>Retry</button></div>
      ) : results.length === 0 ? (
        <div className="state"><div style={{ fontSize: 40 }}>🌘</div><div>No {tab} found for “{q.trim()}”.</div></div>
      ) : tab === 'users' ? (
        <div className="msg-list">
          {users.map((u) => {
            const avatar = u.avatar_url || fallbackAvatar(u.username);
            return (
              <button key={u.id} className="msg-row" onClick={() => navigate(`/u/${u.username}`)}>
                <img className="msg-av" src={avatar} alt="" />
                <div className="msg-row-body">
                  <div className="msg-name">{u.full_name || u.username}</div>
                  <div className="msg-preview">@{u.username}{u.bio ? ` · ${u.bio}` : ''}</div>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="feed-list">
          {dreams.map((p) => <DreamCard key={p.id} post={p} />)}
        </div>
      )}
    </div>
  );
}
