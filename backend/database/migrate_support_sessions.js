// ─────────────────────────────────────────────────────────────────────────
//  Support conversations (sessions) — lets an agent END a chat so the user
//  gets a fresh conversation next time, with old ones kept as history.
//  Additive + a safe one-time backfill. No drops.
//
//  RUN IT YOURSELF:   node database/migrate_support_sessions.js
// ─────────────────────────────────────────────────────────────────────────
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const migration = `
CREATE TABLE IF NOT EXISTS support_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(10) NOT NULL DEFAULT 'open',           -- 'open' | 'closed'
  started_at TIMESTAMPTZ DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  ended_by UUID REFERENCES admins(id) ON DELETE SET NULL,
  last_message_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_support_sessions_user ON support_sessions(user_id, started_at DESC);

ALTER TABLE support_messages
  ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES support_sessions(id) ON DELETE CASCADE;

-- One-time backfill: every existing message → a single OPEN session per user,
-- so current conversations keep working (and can now be ended). Idempotent:
-- re-running finds no NULL session_id rows and does nothing.
DO $$
DECLARE r RECORD; sid UUID;
BEGIN
  FOR r IN SELECT DISTINCT user_id FROM support_messages WHERE session_id IS NULL LOOP
    INSERT INTO support_sessions (user_id, status, started_at, last_message_at)
    SELECT r.user_id, 'open', MIN(created_at), MAX(created_at)
      FROM support_messages WHERE user_id = r.user_id AND session_id IS NULL
    RETURNING id INTO sid;
    UPDATE support_messages SET session_id = sid WHERE user_id = r.user_id AND session_id IS NULL;
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS idx_support_messages_session ON support_messages(session_id, created_at);
`;

(async () => {
  console.log('Running support sessions migration…');
  try {
    await pool.query(migration);
    console.log('✓ support_sessions + session_id ready (existing chats backfilled).');
  } catch (err) {
    console.error('✗ Migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
