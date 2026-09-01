import React, { useEffect, useState, useCallback } from 'react';
import { Sparkles, MessageCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { timeAgo } from '../components/JournalCard.jsx';

export default function Matches() {
  const navigate = useNavigate();
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // A failed request must not render as an empty state — telling someone their
  // own data does not exist is worse than admitting the request failed.
  const load = useCallback(() => {
    setLoading(true); setError(false);
    api.matches()
      .then((d) => {
        // De-dup by matched user, keep the strongest match.
        const byUser = new Map();
        (d.matches || []).forEach((m) => {
          const cur = byUser.get(m.matched_user_id);
          if (!cur || m.similarity_score > cur.similarity_score) byUser.set(m.matched_user_id, m);
        });
        setMatches([...byUser.values()].sort((a, b) => b.similarity_score - a.similarity_score));
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const message = (m) => navigate(`/messages/${m.matched_user_id}`, { state: { username: m.matched_username, avatar: m.matched_avatar } });

  if (loading) return <div className="state"><div className="spinner" /><div>Finding your dream matches…</div></div>;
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
          <div className="dim" style={{ fontSize: 13, maxWidth: 340, textAlign: 'center' }}>Post a public dream — when someone shares 85%+ of your dream's symbols, you'll both match here.</div>
          <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => navigate('/create')}>Share a dream</button>
        </div>
      ) : (
        <div className="match-grid">
          {matches.map((m) => {
            const pct = Math.round((m.similarity_score || 0) * 100);
            const avatar = m.matched_avatar || `https://api.dicebear.com/7.x/thumbs/png?seed=${m.matched_username}`;
            return (
              <div className="match-card" key={m.matched_user_id + m.matched_dream_id}>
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
                  <button className="btn btn-primary btn-block" onClick={() => message(m)}><MessageCircle size={14} style={{ verticalAlign: -2, marginRight: 6 }} /> Message {m.matched_username}</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
