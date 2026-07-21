// ─────────────────────────────────────────────────────────────────────────
//  Support triage — why a message reached a human, and how urgent it is.
//  Additive only (nullable columns on support_messages). No drops.
//
//  RUN IT YOURSELF:   node database/migrate_support_triage.js
//
//  These columns are written on the USER message that escalated, so the agent
//  inbox can sort by urgency and show what the assistant already tried instead
//  of every ticket looking identical.
//
//  bot_priority:  2 = urgent (billing/safety)   1 = high (asked for a human,
//                 or the assistant errored)     0 = normal (just unanswered)
// ─────────────────────────────────────────────────────────────────────────
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const migration = `
ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS bot_reason    TEXT;
ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS bot_priority  SMALLINT;
ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS bot_sources   TEXT[];
ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS bot_top_score REAL;

-- Inbox triage: find the open escalations fastest (urgent first, then oldest).
CREATE INDEX IF NOT EXISTS idx_support_triage
  ON support_messages (bot_priority DESC, created_at ASC)
  WHERE sender = 'user' AND read_by_admin = false;
`;

(async () => {
  console.log('Running support triage migration…');
  try {
    await pool.query(migration);
    console.log('✓ support_messages triage columns + index ready.');
  } catch (err) {
    console.error('✗ Migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
