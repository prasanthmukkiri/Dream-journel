import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { smartBack } from '../utils/smartBack';
import { api } from '../lib/api';
import DreamCard from '../components/DreamCard.jsx';

export default function Saved() {
  const navigate = useNavigate();
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // A failed request must not render as "you have nothing saved" — that is a
  // confident, wrong statement about the user's own data.
  const load = useCallback(() => {
    setLoading(true); setError(false);
    api.savedPosts()
      .then((d) => setPosts(d.posts || []))
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="feed">
      <div className="editp-head">
        <button className="ep-back" onClick={() => smartBack(navigate, '/')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>🔖 Saved</h1>
        <span style={{ width: 38 }} />
      </div>

      {loading ? (
        <div className="state"><div className="spinner" /></div>
      ) : error ? (
        <div className="state"><div style={{ fontSize: 34 }}>😴</div><div>Couldn’t load your saved dreams.</div><button className="btn" onClick={load}>Retry</button></div>
      ) : posts.length === 0 ? (
        <div className="state"><div style={{ fontSize: 40 }}>🔖</div><div>No saved dreams yet.</div><div className="dim" style={{ fontSize: 13 }}>Tap Save on any dream to keep it here.</div></div>
      ) : (
        <div className="feed-list">
          {posts.map((p) => <DreamCard key={p.id} post={p} />)}
        </div>
      )}
    </div>
  );
}
