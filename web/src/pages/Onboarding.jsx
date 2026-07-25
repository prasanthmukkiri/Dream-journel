import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';

// Each tile maps to real dream symbols/themes so the cold-start ranker's
// interest↔dream overlap actually fires (see forYouService cold-start).
const INTERESTS = [
  { key: 'water', emoji: '🌊', label: 'Water & Oceans', slugs: ['water', 'ocean', 'river', 'sea', 'lake', 'rain'] },
  { key: 'flight', emoji: '🕊️', label: 'Flying & Freedom', slugs: ['flight', 'flying', 'freedom', 'sky'] },
  { key: 'falling', emoji: '🕳️', label: 'Falling', slugs: ['falling', 'fall'] },
  { key: 'cities', emoji: '🏙️', label: 'Cities & Places', slugs: ['city', 'temple', 'streets'] },
  { key: 'cosmos', emoji: '🌌', label: 'Cosmos & Stars', slugs: ['stars', 'clouds', 'light', 'transcendence'] },
  { key: 'identity', emoji: '🪞', label: 'Mirrors & Identity', slugs: ['mirror', 'reflection', 'identity', 'self-discovery'] },
  { key: 'mystery', emoji: '🔮', label: 'Mystery', slugs: ['mystery', 'shadow', 'guidance'] },
  { key: 'love', emoji: '💗', label: 'Love & Connection', slugs: ['connection', 'family', 'reunion'] },
  { key: 'surreal', emoji: '🌀', label: 'Surreal & Transformation', slugs: ['transformation', 'surreal'] },
  { key: 'memory', emoji: '🧠', label: 'Memory & Nostalgia', slugs: ['memory', 'nostalgia', 'reflection'] },
  { key: 'nature', emoji: '🌿', label: 'Nature', slugs: ['nature', 'forest', 'mountain', 'river'] },
  { key: 'fear', emoji: '😱', label: 'Nightmares & Fear', slugs: ['facing fears', 'shadow', 'chase', 'nightmare'] },
  { key: 'spiritual', emoji: '✨', label: 'Lucid & Spiritual', slugs: ['spirituality', 'transcendence', 'guidance', 'lucid'] },
  { key: 'adventure', emoji: '🧭', label: 'Adventure', slugs: ['exploration', 'adventure', 'journey'] },
  { key: 'peace', emoji: '🌙', label: 'Peace & Serenity', slugs: ['light', 'calm', 'serenity'] },
  { key: 'growth', emoji: '🎭', label: 'Growth & Self', slugs: ['self-discovery', 'personal growth', 'vulnerability', 'identity'] },
];

export default function Onboarding() {
  const navigate = useNavigate();
  const [picked, setPicked] = useState(() => new Set());
  const [saving, setSaving] = useState(false);

  const toggle = (key) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const finish = async (skip = false) => {
    if (saving) return;
    setSaving(true);
    const slugs = skip ? [] : [...new Set(
      INTERESTS.filter((i) => picked.has(i.key)).flatMap((i) => i.slugs)
    )];
    // Never block entry to the app on this — persist best-effort, then continue.
    try { await api.saveOnboarding(slugs); } catch { /* non-fatal */ }
    navigate('/', { replace: true });
  };

  const count = picked.size;

  return (
    <div className="onb">
      <div className="onb-card">
        <div className="onb-head">
          <div className="onb-kicker">✨ Personalize your feed</div>
          <h1 className="onb-title">What do you dream about?</h1>
          <p className="onb-sub">Pick a few that pull at you — your For You feed will lean toward dreams that resonate. You can always change later.</p>
        </div>

        <div className="onb-grid">
          {INTERESTS.map((i) => {
            const on = picked.has(i.key);
            return (
              <button
                key={i.key}
                type="button"
                className={'onb-tile' + (on ? ' on' : '')}
                onClick={() => toggle(i.key)}
                aria-pressed={on}
              >
                <span className="onb-emoji">{i.emoji}</span>
                <span className="onb-label">{i.label}</span>
                {on ? <span className="onb-check">✓</span> : null}
              </button>
            );
          })}
        </div>

        <div className="onb-foot">
          <button className="btn btn-primary btn-lg onb-continue" onClick={() => finish(false)} disabled={saving}>
            {saving ? <span className="spinner" /> : count ? `Continue with ${count} ${count === 1 ? 'interest' : 'interests'}` : 'Continue'}
          </button>
          <button className="linklike onb-skip" onClick={() => finish(true)} disabled={saving}>Skip for now</button>
        </div>
      </div>
    </div>
  );
}
