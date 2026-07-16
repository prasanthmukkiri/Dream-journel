// Per-user DM thread state: read timestamps (for unread badges) + mute flags.
// Columns are per side of the pair (lo/hi) matching dm_threads' canonical order.
//   RUN IT:  cd backend/database && node migrate_dm_state.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const migration = `
ALTER TABLE dm_threads ADD COLUMN IF NOT EXISTS lo_read_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE dm_threads ADD COLUMN IF NOT EXISTS hi_read_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE dm_threads ADD COLUMN IF NOT EXISTS lo_muted BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE dm_threads ADD COLUMN IF NOT EXISTS hi_muted BOOLEAN NOT NULL DEFAULT false;
`;

(async () => {
  console.log('Running DM-state migration…');
  try {
    await pool.query(migration);
    console.log('✓ DM-state migration completed.');
  } catch (err) {
    console.error('✗ migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
