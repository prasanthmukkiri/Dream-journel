// Per-user conversation state so "clear chat" and "delete conversation" affect
// only the acting user, not both sides.
//   cleared_at : hide messages older than this (for me only)
//   hidden     : drop the thread from my list until a new message arrives
//   RUN IT:  cd backend/database && node migrate_dm_peruser.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const migration = `
ALTER TABLE dm_threads ADD COLUMN IF NOT EXISTS lo_cleared_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE dm_threads ADD COLUMN IF NOT EXISTS hi_cleared_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE dm_threads ADD COLUMN IF NOT EXISTS lo_hidden BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE dm_threads ADD COLUMN IF NOT EXISTS hi_hidden BOOLEAN NOT NULL DEFAULT false;
`;

(async () => {
  console.log('Running DM per-user-state migration…');
  try {
    await pool.query(migration);
    console.log('✓ DM per-user-state migration completed.');
  } catch (err) {
    console.error('✗ migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
