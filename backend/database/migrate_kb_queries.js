// ─────────────────────────────────────────────────────────────────────────
//  Support analytics — every question asked of the assistant.
//  Additive only. RUN:  node database/migrate_kb_queries.js
//
//  Why this exists: Tier-1 questions that the assistant fails are the single
//  best signal for which article to write next — but they never became tickets,
//  so until now they vanished. Logging them turns "the bot couldn't answer"
//  into a ranked to-do list.
//
//  user_id is ON DELETE CASCADE on purpose: our own Delete Account article
//  promises we remove "all associated data", and a support question is the
//  user's own words. Keeping it after deletion would break that promise.
// ─────────────────────────────────────────────────────────────────────────
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const migration = `
CREATE TABLE IF NOT EXISTS kb_queries (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID REFERENCES users(id) ON DELETE CASCADE,
  question   TEXT NOT NULL,
  answered   BOOLEAN NOT NULL,
  reason     TEXT,          -- ok | no_match | low_confidence | model_abstained | high_stakes | …
  top_score  REAL,          -- best retrieval similarity, even when we declined to answer
  top_slug   TEXT,          -- best-matching article (for coverage stats)
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- The gap list: unanswered questions, newest first.
CREATE INDEX IF NOT EXISTS idx_kb_queries_gaps
  ON kb_queries (created_at DESC) WHERE answered = false;

-- Coverage: which articles actually carry the load.
CREATE INDEX IF NOT EXISTS idx_kb_queries_slug ON kb_queries (top_slug);
`;

(async () => {
  console.log('Running kb_queries migration…');
  try {
    await pool.query(migration);
    console.log('✓ kb_queries table + indexes ready.');
  } catch (err) {
    console.error('✗ Migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
