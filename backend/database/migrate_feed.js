// ─────────────────────────────────────────────────────────────────────────
//  Phase 2/3 recommendation-feed migration.
//  Additive only — new extension, columns, and tables. No drops.
//
//  RUN IT YOURSELF:   node database/migrate_feed.js
//  (Nothing here executes automatically; review the SQL below first.)
//
//  Requires pgvector (Neon supports it). Embedding dimension = 768
//  (Google text-embedding-004).
// ─────────────────────────────────────────────────────────────────────────
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const EMBED_DIM = 768;

const migration = `
-- pgvector: vector type + cosine search
CREATE EXTENSION IF NOT EXISTS vector;

-- ── Dream embedding + denormalised social counters ──────────────────────
ALTER TABLE dreams ADD COLUMN IF NOT EXISTS embedding vector(${EMBED_DIM});
ALTER TABLE dreams ADD COLUMN IF NOT EXISTS dreamt_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE dreams ADD COLUMN IF NOT EXISTS play_count   INTEGER NOT NULL DEFAULT 0;

-- HNSW index for fast cosine nearest-neighbour search on dream embeddings
CREATE INDEX IF NOT EXISTS idx_dreams_embedding
  ON dreams USING hnsw (embedding vector_cosine_ops);

-- ── User taste vector + onboarding interests ────────────────────────────
ALTER TABLE users ADD COLUMN IF NOT EXISTS taste_vector vector(${EMBED_DIM});
ALTER TABLE users ADD COLUMN IF NOT EXISTS onboarding_interests TEXT[] NOT NULL DEFAULT '{}';

-- ── "Dreamt this" reactions ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS dreamt_this (
  user_id  UUID NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  dream_id UUID NOT NULL REFERENCES dreams(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (user_id, dream_id)
);
CREATE INDEX IF NOT EXISTS idx_dreamt_dream ON dreamt_this(dream_id);
CREATE INDEX IF NOT EXISTS idx_dreamt_user  ON dreamt_this(user_id);

-- ── Play / listen progress (keep the max fraction reached per user+dream) ─
CREATE TABLE IF NOT EXISTS dream_plays (
  user_id  UUID NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  dream_id UUID NOT NULL REFERENCES dreams(id) ON DELETE CASCADE,
  max_fraction FLOAT NOT NULL DEFAULT 0,   -- 0..1, highest listen completion
  completed BOOLEAN NOT NULL DEFAULT false, -- crossed the play-completion threshold
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (user_id, dream_id)
);
CREATE INDEX IF NOT EXISTS idx_plays_user ON dream_plays(user_id);

-- ── Impressions (seen) — so we never repeat a dream in a feed ───────────
CREATE TABLE IF NOT EXISTS dream_impressions (
  user_id  UUID NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  dream_id UUID NOT NULL REFERENCES dreams(id) ON DELETE CASCADE,
  seen_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (user_id, dream_id)
);
CREATE INDEX IF NOT EXISTS idx_impressions_user ON dream_impressions(user_id, seen_at DESC);

-- Trending lookups (last 48h by social counters)
CREATE INDEX IF NOT EXISTS idx_dreams_trending
  ON dreams(created_at DESC) WHERE is_public = true;

-- ── Moderation: reports + blocks (Play UGC policy) ──────────────────────
CREATE TABLE IF NOT EXISTS reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dream_id UUID REFERENCES dreams(id) ON DELETE CASCADE,
  reported_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, created_at DESC);

CREATE TABLE IF NOT EXISTS blocks (
  blocker_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (blocker_id, blocked_id)
);
CREATE INDEX IF NOT EXISTS idx_blocks_blocker ON blocks(blocker_id);
CREATE INDEX IF NOT EXISTS idx_blocks_blocked ON blocks(blocked_id);
`;

async function migrate() {
  console.log('Running Phase 2/3 feed migration…');
  try {
    await pool.query(migration);
    console.log('✓ Feed migration completed.');
  } catch (err) {
    console.error('✗ Feed migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

migrate();
