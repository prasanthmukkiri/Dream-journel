import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Trophy, ChevronUp, MessageCircle, Share2 } from 'lucide-react';
import { api } from '../lib/api';

const GRADS = [
  ['#a855f7', '#6d28d9', '#160627'], ['#ec4899', '#9d174d', '#240a1c'],
  ['#06b6d4', '#0e7490', '#06121a'], ['#6366f1', '#4338ca', '#0c0a22'],
  ['#f59e0b', '#b45309', '#170f04'], ['#10b981', '#047857', '#04130d'],
];
const MOTIFS = ['🌙', '✨', '🪐', '⭐', '🌌', '🔭'];
const hashOf = (s = '') => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
const gradFor = (id = '') => GRADS[hashOf(id) % GRADS.length];
const motifFor = (id = '') => MOTIFS[(hashOf(id) >> 3) % MOTIFS.length];

// Shared renderer for a period's Top-5 (used by the feed showcase + the archive).
export function TopEntries({ data, onArchive }) {
  const navigate = useNavigate();
  const entries = data?.entries || [];
  if (entries.length === 0) {
    return (
      <div className="state">
        <div><Trophy size={40} strokeWidth={1.5} /></div>
        <div style={{ fontSize: 18, color: 'var(--text)' }}>Top Dreams are being curated</div>
        <div style={{ maxWidth: 380 }}>The best 5 dreams of this period will appear here once enough dreams are shared.</div>
      </div>
    );
  }
  const open = (post) => post && navigate(`/dream/${post.id}`);

  return (
    <div className="top-wrap">
      <div className="top-hero">
        <div className="top-hero-row">
          <div className="top-badge"><Trophy size={13} strokeWidth={2.4} /> TOP DREAMS</div>
          {onArchive ? <button className="top-archive-link" onClick={onArchive}>Past winners ›</button> : null}
        </div>
        {data.period?.label ? <div className="top-period">{data.period.label}{data.period.status === 'final' ? ' · final' : ''}</div> : null}
        {data.editorial ? <p className="top-editorial">{data.editorial}</p> : null}
      </div>

      <div className="top-list">
        {entries.map((e) => {
          const post = e.post || {};
          const media = post.media_type === 'video' ? (post.thumb_url || post.image_url || post.video_url) : (post.thumb_url || post.image_url);
          const grad = gradFor(post.id);
          return (
            <article key={post.id || e.rank} className={'top-entry' + (e.rank === 1 ? ' featured' : '')} onClick={() => open(post)}>
              <div className={'top-rank rank-' + e.rank}>#{e.rank}</div>
              <div className="top-thumb" style={media ? undefined : { background: `linear-gradient(150deg, ${grad[0]}, ${grad[1]}, ${grad[2]})` }}>
                {media ? <img src={media} alt="" loading="lazy" /> : <span className="top-motif">{motifFor(post.id)}</span>}
                {post.media_type === 'video' ? <span className="top-clip">▶</span> : null}
              </div>
              <div className="top-content">
                <h3 className="top-title">{post.title || 'Untitled dream'}</h3>
                <div className="top-by">{post.is_anonymous ? 'Anonymous' : `u/${post.author}`}</div>
                <div className="top-stats">
                  <span title="upvotes"><ChevronUp size={13} strokeWidth={2.6} /> {Math.max(0, e.likes)}</span>
                  <span title="commenters"><MessageCircle size={12} strokeWidth={2.2} /> {e.comments}</span>
                  <span title="shares"><Share2 size={12} strokeWidth={2.2} /> {e.shares}</span>
                </div>
                {e.ai_review ? <p className="top-review">“{e.ai_review}”</p> : null}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

export default function TopShowcase() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    api.top()
      .then((d) => { if (alive) setData(d); })
      .catch(() => { if (alive) setError(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  if (loading) return <div className="state"><div className="spinner" /><div>Curating the best dreams…</div></div>;
  if (error) return <div className="state"><div><Trophy size={34} strokeWidth={1.5} /></div><div>Couldn’t load Top Dreams.</div></div>;

  return <TopEntries data={data} onArchive={() => navigate('/top')} />;
}
