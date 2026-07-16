import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';

export default function FollowList() {
  const { username, tab } = useParams(); // tab = 'followers' | 'following'
  const navigate = useNavigate();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fn = tab === 'following' ? api.following : api.followers;
    fn(username).then((d) => setUsers(d.users || [])).catch(() => {}).finally(() => setLoading(false));
  }, [username, tab]);

  return (
    <div className="msgs">
      <div className="editp-head">
        <button className="ep-back" onClick={() => navigate(`/u/${username}`)}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22, textTransform: 'capitalize' }}>{tab}</h1>
        <span style={{ width: 38 }} />
      </div>

      {loading ? (
        <div className="state"><div className="spinner" /></div>
      ) : users.length === 0 ? (
        <div className="state"><div style={{ fontSize: 40 }}>👤</div><div>No {tab} yet.</div></div>
      ) : (
        <div className="msg-list">
          {users.map((u) => {
            const avatar = u.avatar_url || `https://api.dicebear.com/7.x/thumbs/png?seed=${u.username}`;
            return (
              <button key={u.id} className="msg-row" onClick={() => navigate(`/u/${u.username}`)}>
                <img className="msg-av" src={avatar} alt="" />
                <div className="msg-row-body">
                  <div className="msg-name">{u.full_name || u.username}</div>
                  <div className="msg-preview">@{u.username}</div>
                </div>
                {u.dream_streak ? <span className="search-streak">🔥 {u.dream_streak}</span> : null}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
