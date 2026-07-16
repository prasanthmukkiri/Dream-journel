import React, { useEffect, useState, useCallback } from 'react';
import { adminApi } from '../adminApi';
import AdminShell from '../AdminShell.jsx';
import { timeAgo } from '../../components/JournalCard.jsx';

const FILTERS = [['all', 'All'], ['public', 'Public'], ['private', 'Private'], ['reported', 'Reported']];

export default function AdminDreams() {
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [dreams, setDreams] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState(null);
  const [toast, setToast] = useState('');
  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2200); };

  const load = useCallback((p = 1, term = '', f = 'all') => {
    setLoading(true);
    adminApi.dreams(p, term, f).then((d) => { setDreams(d.dreams || []); setPage(p); setHasMore(!!d.hasMore); }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(1, search, filter); /* eslint-disable-next-line */ }, [filter]);
  useEffect(() => {
    const t = setTimeout(() => { if (q !== search) { setSearch(q); load(1, q, filter); } }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line
  }, [q]);

  const toggleVisibility = async (d) => {
    try {
      const r = await adminApi.setDreamVisibility(d.id, !d.is_public);
      setDreams((ds) => ds.map((x) => (x.id === d.id ? { ...x, is_public: r.dream.is_public } : x)));
      if (sel?.id === d.id) setSel((s) => ({ ...s, is_public: r.dream.is_public }));
      showToast(r.dream.is_public ? 'Made public' : 'Made private');
    } catch (e) { showToast(e.message || 'Failed'); }
  };

  const remove = async (d) => {
    if (!window.confirm(`Delete "${d.title || 'Untitled'}" by @${d.username}? This is permanent.`)) return;
    try { await adminApi.deleteDream(d.id); setDreams((ds) => ds.filter((x) => x.id !== d.id)); setSel(null); showToast('Dream deleted'); }
    catch (e) { showToast(e.message || 'Failed'); }
  };

  return (
    <AdminShell title="Dreams" subtitle="Browse & moderate all dream content">
      {toast ? <div className="adm-toast">{toast}</div> : null}

      <div className="adm-card">
        <div className="adm-toolbar">
          <input className="adm-input" style={{ flex: 1 }} placeholder="Search by title, story or author…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="adm-tabs" style={{ margin: 0 }}>
            {FILTERS.map(([k, label]) => <button key={k} className={'adm-tab' + (filter === k ? ' active' : '')} onClick={() => setFilter(k)}>{label}</button>)}
          </div>
        </div>

        {loading ? <div className="adm-loading"><span className="adm-spin" /></div>
        : dreams.length === 0 ? <div className="adm-empty" style={{ padding: 30 }}>No dreams found.</div>
        : (
          <div className="adm-dream-grid">
            {dreams.map((d) => (
              <button key={d.id} className="adm-dream-card" onClick={() => setSel(d)}>
                <div className="adm-dream-thumb">
                  {d.image_url ? <img src={d.image_url} alt="" loading="lazy" /> : <span className="adm-dream-motif">🌙</span>}
                  {d.video_url ? <span className="adm-dream-clip">▶</span> : null}
                  <span className={'adm-badge float ' + (d.reported ? 'danger' : d.is_public ? 'ok' : 'warn')}>{d.reported ? 'Reported' : d.is_public ? 'Public' : 'Private'}</span>
                </div>
                <div className="adm-dream-body">
                  <div className="adm-mini-name">{d.title || 'Untitled dream'}</div>
                  <div className="adm-mini-sub">{d.is_anonymous ? '🕶 Anonymous' : `@${d.username}`} · {timeAgo(d.created_at)}</div>
                  <div className="adm-dream-stats">▲ {Math.max(0, d.score || 0)} · 💬 {d.comment_count || 0}{d.mood ? ` · ${d.mood}` : ''}</div>
                </div>
              </button>
            ))}
          </div>
        )}

        <div className="adm-pager">
          <button className="adm-btn" disabled={page <= 1} onClick={() => load(page - 1, search, filter)}>← Prev</button>
          <span className="adm-dim">Page {page}</span>
          <button className="adm-btn" disabled={!hasMore} onClick={() => load(page + 1, search, filter)}>Next →</button>
        </div>
      </div>

      {sel ? (
        <div className="adm-modal" onClick={() => setSel(null)}>
          <div className="adm-dialog wide" onClick={(e) => e.stopPropagation()}>
            <div className="adm-dialog-head">
              <div><div className="adm-dialog-name">{sel.title || 'Untitled dream'}</div><div className="adm-mini-sub">{sel.is_anonymous ? '🕶 Anonymous' : `@${sel.username}`} · {new Date(sel.created_at).toLocaleString()}</div></div>
              <button className="adm-x" onClick={() => setSel(null)}>✕</button>
            </div>
            {sel.image_url ? <img className="adm-dream-full" src={sel.image_url} alt="" /> : null}
            {sel.transcript ? <p className="adm-report-text" style={{ maxHeight: 160, overflowY: 'auto' }}>{sel.transcript}</p> : null}
            <div className="adm-kv">
              <div><span>Status</span><b><span className={'adm-badge ' + (sel.is_public ? 'ok' : 'warn')}>{sel.is_public ? 'public' : 'private'}</span></b></div>
              <div><span>Score</span><b>{Math.max(0, sel.score || 0)}</b></div>
              <div><span>Comments</span><b>{sel.comment_count || 0}</b></div>
              <div><span>Mood</span><b style={{ textTransform: 'capitalize' }}>{sel.mood || '—'}</b></div>
            </div>
            <div className="adm-actions">
              <button className="adm-btn" onClick={() => window.open(`/dream/${sel.id}`, '_blank', 'noopener')}>👁 View in app</button>
              <button className="adm-btn adm-btn-warn" onClick={() => toggleVisibility(sel)}>{sel.is_public ? '🔒 Make private' : '🌐 Make public'}</button>
              <button className="adm-btn adm-btn-danger" onClick={() => remove(sel)}>🗑 Delete dream</button>
            </div>
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
}
