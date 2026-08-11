import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { smartBack } from '../utils/smartBack';
import { api } from '../lib/api';
import DreamCard from '../components/DreamCard.jsx';

export default function Saved() {
  const navigate = useNavigate();
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.savedPosts().then((d) => setPosts(d.posts || [])).catch(() => {}).finally(() => setLoading(false));
  }, []);

  return (
    <div className="feed">
      <div className="editp-head">
        <button className="ep-back" onClick={() => smartBack(navigate, '/')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>🔖 Saved</h1>
        <span style={{ width: 38 }} />
      </div>

      {loading ? (
        <div className="state"><div className="spinner" /></div>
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
