// Support "waiting for an agent" state. A session is now PENDING (user waiting,
// spinner shown) until an agent accepts — accepted_at marks that moment.
// Additive + safe backfill. RUN: node database/migrate_support_accepted.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

const migration = `
ALTER TABLE support_sessions ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ;

-- Backfill: any session that already has an admin reply was effectively accepted,
-- so existing/old conversations open as "connected", not stuck on "connecting…".
UPDATE support_sessions s SET accepted_at = s.started_at
  WHERE accepted_at IS NULL
    AND EXISTS (SELECT 1 FROM support_messages m WHERE m.session_id = s.id AND m.sender = 'admin');
`;

(async () => {
  console.log('Running support accepted_at migration…');
  try {
    await pool.query(migration);
    console.log('✓ support_sessions.accepted_at ready (existing answered chats marked accepted).');
  } catch (err) {
    console.error('✗ Migration failed:', err.message);
    process.exit(1);
  } finally { await pool.end(); }
})();
