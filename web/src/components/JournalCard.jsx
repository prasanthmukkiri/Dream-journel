import React, { useState } from 'react';

// Deterministic gradient + motif for text-only dreams (mirrors mobile JournalCard).
const DREAM_GRADS = [
  ['#a855f7', '#6d28d9', '#160627'], ['#ec4899', '#9d174d', '#240a1c'],
  ['#06b6d4', '#0e7490', '#06121a'], ['#6366f1', '#4338ca', '#0c0a22'],
  ['#f59e0b', '#b45309', '#170f04'], ['#10b981', '#047857', '#04130d'],
  ['#f43f5e', '#9f1239', '#1c0710'], ['#3b82f6', '#1e40af', '#070f22'],
];
const DREAM_MOTIFS = ['🌙', '✨', '🪐', '⭐', '🌌', '🔭', '🚀', '⚡', '👁️', '🔥'];
const hashOf = (s = '') => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
export const dreamStyle = (id = '') => {
  const h = hashOf(id);
  return { grad: DREAM_GRADS[h % DREAM_GRADS.length], motif: DREAM_MOTIFS[(h >> 3) % DREAM_MOTIFS.length], rot: ((h >> 5) % 40) - 20 };
};
export const timeAgo = (d) => {
  if (!d) return '';
  const s = Math.floor((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60); if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60); if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24); if (days < 7) return `${days}d ago`;
  return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

export default function JournalCard({ item, onPress, onDelete }) {
  const [confirm, setConfirm] = useState(false);
  const isText = !item.image_url;
  const ds = isText ? dreamStyle(item.id) : null;
  const story = (item.transcript || '').trim();

  return (
    <div className="jcard" onClick={() => { if (!confirm) onPress?.(item); }}>
      {/* Cover */}
      <div className="jcard-cover" style={isText ? { background: `linear-gradient(135deg, ${ds.grad[0]}, ${ds.grad[1]}, ${ds.grad[2]})` } : undefined}>
        {isText ? (
          <span className="jcard-motif" style={{ transform: `rotate(${ds.rot}deg)` }}>{ds.motif}</span>
        ) : (
          <img src={item.thumb_url || item.image_url} alt="" loading="lazy" />
        )}
        {item.video_url ? <span className="jcard-play">▶</span> : null}
      </div>

      {/* Body */}
      <div className="jcard-body">
        <div className="jcard-top">
          {item.is_anonymous ? (
            <span className="jvis anon">🕶 Anonymous</span>
          ) : (
            <span className={'jvis ' + (item.is_public ? 'pub' : 'priv')}>
              {item.is_public ? '🌐 Public' : '🔒 Private'}
            </span>
          )}
          <span className="jcard-date">{timeAgo(item.created_at)}</span>
        </div>
        <div className="jcard-title">{item.title || 'Untitled dream'}</div>
        {story ? <div className="jcard-preview">{story}</div> : null}
        <div className="jcard-meta">
          <span className="up">▲</span><span className="jm">{Math.max(0, item.score || 0)}</span>
          <span className="cm">💬</span><span className="jm">{item.comment_count || 0}</span>
          {item.video_url ? <><span className="cl">🎬</span><span className="jm">clip</span></> : null}
        </div>
      </div>

      {/* Delete affordance (own posts only) */}
      {onDelete ? (
        confirm ? (
          <div className="jcard-del" onClick={(e) => e.stopPropagation()}>
            <button className="jdel-cancel" onClick={() => setConfirm(false)}>Cancel</button>
            <button className="jdel-go" onClick={() => { setConfirm(false); onDelete(item.id); }}>🗑 Delete</button>
          </div>
        ) : (
          <button className="jcard-trash" title="Delete dream" onClick={(e) => { e.stopPropagation(); setConfirm(true); }}>🗑</button>
        )
      ) : null}
    </div>
  );
}
