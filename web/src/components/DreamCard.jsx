import React, { useState } from 'react';
import { MessageCircle, Share2, Bookmark, ChevronUp, ChevronDown } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { timeAgo } from './JournalCard.jsx';

export default function DreamCard({ post }) {
  const navigate = useNavigate();
  const [score, setScore] = useState(post.score || 0);
  const [myVote, setMyVote] = useState(post.my_vote || 0);
  const [saved, setSaved] = useState(!!post.is_saved);
  const [flash, setFlash] = useState('');

  const toggleSave = (e) => {
    e.stopPropagation();
    const next = !saved;
    setSaved(next);
    api.toggleSave(post.id).then((r) => { if (typeof r.saved === 'boolean') setSaved(r.saved); }).catch(() => setSaved(!next));
  };
  const openAuthor = (e) => {
    e.stopPropagation();
    if (!post.is_anonymous && post.author) navigate(`/u/${post.author}`);
  };

  const isVideo = post.media_type === 'video';
  // Feed thumbnail: prefer the downscaled variant to save bandwidth (falls back
  // to the full image for older posts/responses without thumb_url).
  const media = isVideo ? (post.thumb_url || post.image_url || post.video_url) : (post.thumb_url || post.image_url);
  const hasMedia = !!media;
  const avatar = post.author_avatar || `https://api.dicebear.com/7.x/thumbs/png?seed=${post.author}`;
  const open = () => navigate(`/dream/${post.id}`);

  const vote = (e, value) => {
    e.stopPropagation();
    const wasVote = myVote;
    const next = wasVote === value ? 0 : value;
    const delta = next - wasVote;
    setMyVote(next); setScore((s) => s + delta); // optimistic
    // Always send 1/-1 — the backend toggles off on a repeat of the same value.
    api.vote(post.id, 'post', value)
      .then((r) => { setMyVote(r.my_vote); setScore(r.score); })
      .catch(() => { setMyVote(wasVote); setScore((s) => s - delta); });
  };

  const share = async (e) => {
    e.stopPropagation();
    const url = `${window.location.origin}/dream/${post.id}`;
    try { await navigator.clipboard.writeText(url); setFlash('Link copied!'); } catch { setFlash('Copy failed'); }
    api.recordShare(post.id).catch(() => {});
    setTimeout(() => setFlash(''), 1500);
  };

  return (
    <article className="rc" onClick={open}>
      <div className="rc-head">
        {post.is_anonymous ? <span className="rc-av anon">🕶</span> : <img className="rc-av" src={avatar} alt="" />}
        <span className="rc-sub">d/{post.group || 'Dreams'}</span>
        <span className="rc-dot">·</span>
        {post.is_anonymous
          ? <span>Anonymous</span>
          : <span className="rc-author" onClick={openAuthor}>u/{post.author}</span>}
        <span className="rc-dot">·</span>
        <span>{timeAgo(post.created_at)}</span>
        {post.is_anonymous ? <span className="rc-anon-badge">Anonymous</span> : null}
      </div>

      <div className="rc-main">
        <div className="rc-text">
          <h3 className="rc-title">{post.title}</h3>
          {post.body ? <p className="rc-preview">{post.body}</p> : <p className="rc-preview rc-muted">Tap to view this dream.</p>}
        </div>
        {hasMedia ? (
          <div className="rc-thumb">
            {isVideo && !post.image_url
              ? <video src={post.video_url} muted playsInline />
              : <img src={media} alt="" loading="lazy" />}
            {isVideo ? <span className="rc-clip">▶</span> : null}
          </div>
        ) : null}
      </div>

      <div className="rc-actions">
        <div className="rc-vote" onClick={(e) => e.stopPropagation()}>
          <button className={'up' + (myVote === 1 ? ' on' : '')} onClick={(e) => vote(e, 1)}><ChevronUp size={15} strokeWidth={2.6} /></button>
          <span className="rc-score">{Math.max(0, score)}</span>
          <button className={'down' + (myVote === -1 ? ' on' : '')} onClick={(e) => vote(e, -1)}><ChevronDown size={15} strokeWidth={2.6} /></button>
        </div>
        <button className="rc-act" onClick={open}><MessageCircle size={13} strokeWidth={2.2} /> {post.comment_count || 0}</button>
        <button className="rc-act" onClick={share}><Share2 size={13} strokeWidth={2.2} /> {flash || 'Share'}</button>
        <button className={'rc-act' + (saved ? ' saved' : '')} onClick={toggleSave}><Bookmark size={13} strokeWidth={2.2} fill={saved ? 'currentColor' : 'none'} /> {saved ? 'Saved' : 'Save'}</button>
      </div>
    </article>
  );
}
