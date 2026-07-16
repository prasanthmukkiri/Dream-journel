// ─────────────────────────────────────────────────────────────────────────
//  Bi-monthly "Top Dreams" migration.
//  Additive only — new column + tables. No drops.
//
//  1) Share tracking: dreams.share_count + a deduped dream_shares table
//     (mirrors the votes → like_count pattern so shares can't be inflated).
//  2) Snapshot tables: each 2-month window's Top 5 + AI editorial, kept so
//     finished periods stay frozen and browsable (archive).
//
//  RUN IT:  cd backend/database && node migrate_top_dreams.js
// ─────────────────────────────────────────────────────────────────────────
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const migration = `
-- ── Share tracking ──────────────────────────────────────────────────────
ALTER TABLE dreams ADD COLUMN IF NOT EXISTS share_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS dream_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id  UUID NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  dream_id UUID NOT NULL REFERENCES dreams(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE (user_id, dream_id)
);
CREATE INDEX IF NOT EXISTS idx_dream_shares_dream ON dream_shares(dream_id);

-- ── Bi-monthly Top-Dreams snapshots ─────────────────────────────────────
-- One row per 2-month window. status: 'live' (current, recomputed) → 'final' (frozen).
CREATE TABLE IF NOT EXISTS top_dream_periods (
  period_key  TEXT PRIMARY KEY,             -- "YYYY-MM" of the window's start month, e.g. 2026-07
  period_start DATE NOT NULL,
  period_end   DATE NOT NULL,               -- exclusive upper bound
  status      TEXT NOT NULL DEFAULT 'live', -- 'live' | 'final'
  editorial   TEXT,                         -- AI curator's note for the period
  computed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS top_dream_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  period_key TEXT NOT NULL REFERENCES top_dream_periods(period_key) ON DELETE CASCADE,
  dream_id   UUID NOT NULL REFERENCES dreams(id) ON DELETE CASCADE,
  rank       INTEGER NOT NULL,              -- 1..5
  engagement_score INTEGER NOT NULL DEFAULT 0,
  likes    INTEGER NOT NULL DEFAULT 0,
  comments INTEGER NOT NULL DEFAULT 0,
  shares   INTEGER NOT NULL DEFAULT 0,
  ai_review TEXT,                           -- per-dream blurb
  UNIQUE (period_key, dream_id),
  UNIQUE (period_key, rank)
);
CREATE INDEX IF NOT EXISTS idx_top_entries_period ON top_dream_entries(period_key, rank);
`;

(async () => {
  console.log('Running Top-Dreams migration…');
  try {
    await pool.query(migration);
    console.log('✓ Top-Dreams migration completed.');
  } catch (err) {
    console.error('✗ Top-Dreams migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
