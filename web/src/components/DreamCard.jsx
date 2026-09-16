import React, { useState } from 'react';
import { MessageCircle, Share2, Bookmark, ChevronUp, ChevronDown } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../auth.jsx';
import { promptJoin } from '../utils/joinPrompt';
import { timeAgo } from './JournalCard.jsx';
import { fallbackAvatar } from '../utils/avatar';

// A dream's mood → a colour + emoji, so the feed reads emotionally at a glance.
// The mood text is free-form (AI-generated), so unmapped moods fall back to a
// deterministic colour (never grey) — keep this map in sync with PostCard.js.
const MOODS = {
  surreal: { emoji: '🌀', color: '#c084fc' },
  strange: { emoji: '🌀', color: '#c084fc' },
  dreamy: { emoji: '💭', color: '#c084fc' },
  melancholic: { emoji: '🥀', color: '#8b9dc3' },
  wistful: { emoji: '🍂', color: '#8b9dc3' },
  bittersweet: { emoji: '🥲', color: '#b58bd6' },
  serenity: { emoji: '🕊️', color: '#5eead4' },
  serene: { emoji: '🕊️', color: '#5eead4' },
  peaceful: { emoji: '🕊️', color: '#5eead4' },
  calm: { emoji: '🌿', color: '#6ee7b7' },
  ethereal: { emoji: '🌌', color: '#93c5fd' },
  mysterious: { emoji: '🌫️', color: '#a78bfa' },
  contemplative: { emoji: '🤔', color: '#7dd3fc' },
  nostalgic: { emoji: '🍂', color: '#d6a06a' },
  euphoric: { emoji: '🤩', color: '#fbbf24' },
  enchanting: { emoji: '✨', color: '#f0abfc' },
  enchanted: { emoji: '✨', color: '#f0abfc' },
  whimsical: { emoji: '🎈', color: '#fca5a5' },
  wonder: { emoji: '🌠', color: '#67e8f9' },
  hopeful: { emoji: '🌅', color: '#fcd34d' },
  happy: { emoji: '😊', color: '#fbbf24' },
  joyful: { emoji: '😊', color: '#fbbf24' },
  exciting: { emoji: '⚡', color: '#f472b6' },
  adventurous: { emoji: '🧭', color: '#f59e0b' },
  romantic: { emoji: '💗', color: '#fb7185' },
  foreboding: { emoji: '🌑', color: '#94a3b8' },
  uneasy: { emoji: '😟', color: '#fb923c' },
  anxious: { emoji: '😰', color: '#fb923c' },
  turbulent: { emoji: '🌊', color: '#38bdf8' },
  scary: { emoji: '😱', color: '#f87171' },
  nightmare: { emoji: '💀', color: '#ef4444' },
  sad: { emoji: '🌧️', color: '#60a5fa' },
  lonely: { emoji: '🌑', color: '#818cf8' },
  lucid: { emoji: '✨', color: '#67e8f9' },
};
const MOOD_PALETTE = ['#a78bfa', '#f472b6', '#5eead4', '#fbbf24', '#60a5fa', '#fb7185', '#67e8f9', '#c084fc', '#f59e0b', '#34d399', '#f0abfc', '#93c5fd'];
const hashColor = (str) => {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return MOOD_PALETTE[h % MOOD_PALETTE.length];
};
const moodStyle = (m) => {
  const k = String(m || '').toLowerCase().trim();
  return MOODS[k] || { emoji: '🌙', color: hashColor(k) };
};

// Symbols are the "cover art" of a text dream — give the common ones an emoji so
// the chips read visually. Unknown symbols just show the word. (Sync with PostCard.js.)
const SYMBOL_EMOJI = {
  ocean: '🌊', sea: '🌊', water: '🌊', wave: '🌊', river: '🏞️', lake: '🏞️', rain: '🌧️', storm: '⛈️',
  mirror: '🪞', glass: '🔷', city: '🏙️', village: '🏘️', house: '🏠', home: '🏠', room: '🚪', door: '🚪',
  hallway: '🚪', corridor: '🚪', road: '🛣️', street: '🛣️', path: '🛤️', bridge: '🌉', car: '🚗', train: '🚆',
  boat: '⛵', ship: '🚢', flight: '🛫', flying: '🛫', fly: '🛫', wings: '🪽', kite: '🪁', fall: '🕳️', falling: '🕳️',
  sky: '🌌', stars: '🌟', star: '🌟', moon: '🌙', sun: '☀️', light: '💡', dark: '🌑', shadow: '👤',
  fire: '🔥', blood: '🩸', death: '💀', dead: '💀', ghost: '👻', monster: '👹', snake: '🐍', dog: '🐕',
  cat: '🐈', bird: '🐦', fish: '🐟', horse: '🐎', forest: '🌲', tree: '🌳', woods: '🌲', mountain: '⛰️',
  cave: '🕳️', beach: '🏖️', island: '🏝️', clouds: '☁️', cloud: '☁️', chase: '🏃', running: '🏃', teeth: '🦷',
  baby: '👶', child: '🧒', food: '🍎', fight: '⚔️', fighting: '⚔️', war: '⚔️', key: '🗝️', clock: '⏰',
  time: '⏳', book: '📖', music: '🎵', phone: '📱', money: '💰', school: '🏫', hospital: '🏥', identity: '🎭',
  breath: '💨', heartbeat: '💓', heart: '❤️', eyes: '👁️', hand: '✋', blood_moon: '🌑', maze: '🌀',
};
const symbolEmoji = (s) => {
  const k = String(s || '').toLowerCase().trim();
  if (SYMBOL_EMOJI[k]) return SYMBOL_EMOJI[k];
  for (const root of Object.keys(SYMBOL_EMOJI)) if (k.includes(root)) return SYMBOL_EMOJI[root];
  return '';
};

export default function DreamCard({ post }) {
  const navigate = useNavigate();
  const { user } = useAuth(); // guests can open/read cards but not react
  const [score, setScore] = useState(post.score || 0);
  const [myVote, setMyVote] = useState(post.my_vote || 0);
  const [saved, setSaved] = useState(!!post.is_saved);
  const [flash, setFlash] = useState('');

  const toggleSave = (e) => {
    e.stopPropagation();
    if (!user) { promptJoin('save dreams'); return; }
    const next = !saved;
    setSaved(next);
    api.toggleSave(post.id).then((r) => { if (typeof r.saved === 'boolean') setSaved(r.saved); }).catch(() => setSaved(!next));
  };
  const openAuthor = (e) => {
    e.stopPropagation();
    if (!post.is_anonymous && post.author) navigate(`/u/${post.author}`);
  };

  const mood = post.mood ? moodStyle(post.mood) : null;
  const accent = mood?.color || '#8b7fd0'; // drives the card's mood tint (falls back to soft violet)
  const symbols = Array.isArray(post.symbols) ? post.symbols.slice(0, 4) : [];
  const openSymbol = (e, sym) => {
    e.stopPropagation();
    navigate(`/search?q=${encodeURIComponent(sym)}&tab=dreams`);
  };

  const isVideo = post.media_type === 'video';
  // Feed thumbnail: prefer the downscaled variant to save bandwidth (falls back
  // to the full image for older posts/responses without thumb_url).
  const media = isVideo ? (post.thumb_url || post.image_url || post.video_url) : (post.thumb_url || post.image_url);
  const hasMedia = !!media;
  const avatar = post.author_avatar || fallbackAvatar(post.author);
  const open = () => navigate(`/dream/${post.id}`);

  const vote = (e, value) => {
    e.stopPropagation();
    if (!user) { promptJoin('upvote dreams'); return; }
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
    if (user) api.recordShare(post.id).catch(() => {});
    setTimeout(() => setFlash(''), 1500);
  };

  return (
    <article className={'rc' + (hasMedia ? ' rc--media' : ' rc--text')} style={{ '--mood': accent }} onClick={open}>
      <div className="rc-head">
        {post.is_anonymous ? <span className="rc-av anon">🕶</span> : <img className="rc-av" src={avatar} alt="" />}
        <span className="rc-sub">d/{post.group || 'Dreams'}</span>
        <span className="rc-dot">·</span>
        {post.is_anonymous
          ? <span>Anonymous</span>
          : <span className="rc-author" onClick={openAuthor}>u/{post.author}</span>}
        <span className="rc-dot">·</span>
        <span>{timeAgo(post.created_at)}</span>
        {mood ? (
          <span className="rc-mood" title={`Mood: ${post.mood}`}>
            <span className="rc-mood-dot">{mood.emoji}</span>{post.mood}
          </span>
        ) : null}
        {post.is_anonymous ? <span className="rc-anon-badge">Anon</span> : null}
      </div>

      <div className="rc-main">
        <div className="rc-text">
          <h3 className="rc-title">{post.title}</h3>
          {post.body ? <p className="rc-preview">{post.body}</p> : <p className="rc-preview rc-muted">Tap to read this dream.</p>}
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

      {symbols.length ? (
        <div className="rc-symbols">
          {symbols.map((sym) => {
            const em = symbolEmoji(sym);
            return (
              <button key={sym} className="rc-symbol" onClick={(e) => openSymbol(e, sym)} title={`Explore dreams about “${sym}”`}>
                {em ? <span className="rc-symbol-em">{em}</span> : null}{sym}
              </button>
            );
          })}
        </div>
      ) : null}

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
