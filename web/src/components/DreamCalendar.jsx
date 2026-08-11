import React, { useState } from 'react';
import JournalCard from './JournalCard.jsx';

// Groups a journal into a month-by-month calendar: a collage box per month
// (photos, or a constellation of that month's dreams when it has no images),
// with a drill-in to one month's entries. Shared by the own Profile and other
// users' profiles so both read the same way. `onDelete` is optional — only your
// own dreams can be deleted, so a viewed profile just omits it.

// Dominant mood → accent color for a month box's glow.
const moodColor = (d) => {
  const m = `${d.mood || ''}`.toLowerCase();
  if (['scary', 'nightmare', 'fear', 'anx', 'dark'].some((k) => m.includes(k))) return '#ec4899';
  if (['happy', 'euphoric', 'joy', 'excit', 'peace', 'lucid'].some((k) => m.includes(k))) return '#22d3ee';
  return '#8b5cf6';
};

const hashOf = (s = '') => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
// Fixed sky "slots" keep the month's words apart from each other and the moon.
const WORD_SLOTS = [[16, 30], [42, 20], [22, 52], [62, 48], [28, 76], [60, 82]];

function Constellation({ dreams }) {
  const pts = dreams.slice(0, 10).map((d) => {
    const h = hashOf(d.id);
    return { x: 14 + (h % 72), y: 20 + ((h >> 7) % 62) };
  });
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ');

  const freq = new Map();
  dreams.forEach((d) => {
    [...(d.symbols || []), ...(d.themes || [])].forEach((w) => {
      const k = String(w).toLowerCase().trim();
      if (k && k.length <= 14) freq.set(k, (freq.get(k) || 0) + 1);
    });
  });
  const words = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

  return (
    <div className="month-sky">
      <span className="month-moon" />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        {pts.length > 1 ? <path d={path} className="month-const-line" /> : null}
        {pts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={i % 3 === 0 ? 1.9 : 1.25} className="month-star" style={{ animationDelay: `${(i * 0.37) % 2.2}s` }} />
        ))}
      </svg>
      {words.map(([w], i) => {
        const [sx, sy] = WORD_SLOTS[i % WORD_SLOTS.length];
        const h = hashOf(w);
        const x = sx + (h % 9) - 4, y = sy + ((h >> 5) % 7) - 3;
        const rot = ((h >> 9) % 13) - 6;
        return (
          <span key={w} className={'month-word w' + Math.min(i, 3)}
            style={{ left: `${x}%`, top: `${y}%`, transform: `rotate(${rot}deg)`, animationDelay: `${(i * 0.9) % 4}s` }}>
            {w}
          </span>
        );
      })}
    </div>
  );
}

export default function DreamCalendar({ dreams, onOpenDream, onDelete }) {
  const [openMonth, setOpenMonth] = useState(null); // 'YYYY-MM' → drill into that month

  const byMonth = new Map();
  (dreams || []).forEach((d) => {
    const dt = new Date(d.created_at);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    if (!byMonth.has(key)) byMonth.set(key, { key, date: new Date(dt.getFullYear(), dt.getMonth(), 1), dreams: [] });
    byMonth.get(key).dreams.push(d);
  });
  const months = [...byMonth.values()].sort((a, b) => b.date - a.date);
  const openGroup = openMonth && months.find((m) => m.key === openMonth);

  // Drill-in: one month's dreams
  if (openGroup) return (
    <>
      <div className="pf-month-head">
        <button className="ep-back pf-month-back" onClick={() => setOpenMonth(null)}>‹</button>
        <div>
          <div className="pf-month-title">{openGroup.date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</div>
          <div className="pf-section-count">{openGroup.dreams.length} {openGroup.dreams.length === 1 ? 'dream' : 'dreams'}</div>
        </div>
      </div>
      <div className="pf-journal">
        {openGroup.dreams.map((item) => (
          <JournalCard key={item.id} item={item} onPress={onOpenDream} onDelete={onDelete} />
        ))}
      </div>
    </>
  );

  // Month grid: a box per month with a collage of that month's dreams
  return (
    <div className="pf-months">
      {months.map((m) => {
        const imgs = m.dreams.filter((d) => d.image_url).slice(0, 4);
        const counts = {};
        m.dreams.forEach((d) => { const c = moodColor(d); counts[c] = (counts[c] || 0) + 1; });
        const glow = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
        return (
          <button key={m.key} className="month-card" style={{ '--mc': glow }} onClick={() => setOpenMonth(m.key)}>
            <div className={'month-collage n' + Math.max(1, Math.min(imgs.length, 4))}>
              {imgs.length
                ? imgs.map((d) => <img key={d.id} src={d.thumb_url || d.image_url} alt="" loading="lazy" />)
                : <Constellation dreams={m.dreams} />}
              <span className="month-count">🌙 {m.dreams.length}</span>
            </div>
            <div className="month-label">{m.date.toLocaleDateString(undefined, { month: 'long' })}</div>
            <div className="month-year">{m.date.getFullYear()}</div>
          </button>
        );
      })}
    </div>
  );
}
