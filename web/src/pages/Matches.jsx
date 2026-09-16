import React, { useEffect, useState, useCallback } from 'react';
import { Sparkles, MessageCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { readCache, writeCache } from '../utils/dataCache';
import { timeAgo } from '../components/JournalCard.jsx';
import SkeletonList from '../components/Skeleton.jsx';
import { fallbackAvatar } from '../utils/avatar';

const CACHE_KEY = 'matches';

export default function Matches() {
  const navigate = useNavigate();
  // Hydrate from the last snapshot so coming back here is instant, the way the
  // mobile screen already behaves via useCachedData. Only a cold start spins.
  const [matches, setMatches] = useState(() => readCache(CACHE_KEY) || []);
  const [loading, setLoading] = useState(() => readCache(CACHE_KEY) === undefined);
  const [error, setError] = useState(false);

  // A failed request must not render as an empty state — telling someone their
  // own data does not exist is worse than admitting the request failed. A failed
  // REVALIDATION is different again: there is already a good list on screen, so
  // it keeps it rather than replacing real matches with an error.
  const load = useCallback((spin) => {
    if (spin) setLoading(true);
    setError(false);
    api.matches()
      .then((d) => {
        // De-dup by matched user, keep the strongest match. The endpoint returns
        // ORDER BY similarity_score DESC, so this agrees with mobile's
        // keep-the-first dedupe — both platforms show the same card set.
        const byUser = new Map();
        (d.matches || []).forEach((m) => {
          const cur = byUser.get(m.matched_user_id);
          if (!cur || m.similarity_score > cur.similarity_score) byUser.set(m.matched_user_id, m);
        });
        const list = [...byUser.values()].sort((a, b) => b.similarity_score - a.similarity_score);
        setMatches(list);
        writeCache(CACHE_KEY, list);
      })
      .catch(() => { if (readCache(CACHE_KEY) === undefined) setError(true); })
      .finally(() => setLoading(false));
  }, []);

  // Revalidate on every mount — the web equivalent of mobile's focus listener,
  // so a match that arrived while you were elsewhere shows up on return.
  useEffect(() => { load(readCache(CACHE_KEY) === undefined); }, [load]);

  const message = (m) => navigate(`/messages/${m.matched_user_id}`, { state: { username: m.matched_username, avatar: m.matched_avatar } });

  if (loading) return <SkeletonList count={3} media label="Finding your dream matches…" />;
  if (error) return <div className="state"><div style={{ fontSize: 34 }}>😴</div><div>Couldn’t load your matches.</div><button className="btn" onClick={load}>Retry</button></div>;

  return (
    <div className="matches">
      <div className="page-head">
        <div>
          <h1 className="page-title">Dream Matches</h1>
          <p className="feed-sub">People who dreamt something strikingly similar to you.</p>
        </div>
      </div>

      {matches.length === 0 ? (
        <div className="state">
          <div><Sparkles size={44} strokeWidth={1.4} /></div>
          <div>No matches yet.</div>
          {/* Matches are semantic, not symbol overlap — this used to promise
              "85%+ of your dream's symbols", which described a rule that is now
              only a fallback for dreams with no embedding. */}
          <div className="dim" style={{ fontSize: 13, maxWidth: 340, textAlign: 'center' }}>Share a dream publicly — when someone dreams something strikingly similar, you'll both show up here.</div>
          <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => navigate('/create')}>Share a dream</button>
        </div>
      ) : (
        <div className="match-grid">
          {matches.map((m) => {
            const pct = Math.round((m.similarity_score || 0) * 100);
            const avatar = m.matched_avatar || fallbackAvatar(m.matched_username);
            // Opening the matched dream is the point of the card — mobile has
            // done this all along; web only offered the DM button.
            return (
              <div
                className="match-card"
                key={m.matched_user_id + m.matched_dream_id}
                role="link"
                tabIndex={0}
                style={{ cursor: 'pointer' }}
                onClick={() => navigate(`/dream/${m.matched_dream_id}`)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/dream/${m.matched_dream_id}`); }
                }}
              >
                <div className="match-imgs">
                  <div className="match-img">{m.my_image_url ? <img src={m.my_image_url} alt="" /> : <span>🌙</span>}<span className="match-tag">You</span></div>
                  <div className="match-pct">{pct}%</div>
                  <div className="match-img">{m.matched_image_url ? <img src={m.matched_image_url} alt="" /> : <span>🌙</span>}<span className="match-tag">Them</span></div>
                </div>
                <div className="match-body">
                  <div className="match-user">
                    <img className="msg-av" src={avatar} alt="" />
                    <div>
                      <div className="msg-name">{m.matched_username}</div>
                      <div className="msg-preview">matched {timeAgo(m.matched_at)}</div>
                    </div>
                  </div>
                  {/* Matches are found by meaning, so a strong one often shares
                      no symbols at all — say what happened rather than nothing. */}
                  {Array.isArray(m.matched_symbols) && m.matched_symbols.length ? (
                    <div className="match-symbols">
                      {m.matched_symbols.slice(0, 5).map((s, i) => <span key={i} className="match-sym">{s}</span>)}
                    </div>
                  ) : (
                    <div className="msg-preview" style={{ marginBottom: 10 }}>a dream a lot like yours</div>
                  )}
                  {/* Sits inside a clickable card, so it must not also open the dream. */}
                  <button className="btn btn-primary btn-block" onClick={(e) => { e.stopPropagation(); message(m); }}><MessageCircle size={14} style={{ verticalAlign: -2, marginRight: 6 }} /> Message {m.matched_username}</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
