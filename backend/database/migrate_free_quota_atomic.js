// Atomic free-daily-image quota: a per-user, per-day counter row so two
// simultaneous requests can't both slip past the check and get an extra free
// image (fixes the check-then-act race). Additive only.
//   RUN IT:  cd backend/database && node migrate_free_quota_atomic.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const migration = `
CREATE TABLE IF NOT EXISTS free_image_usage (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day     DATE NOT NULL,
  count   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
`;

(async () => {
  console.log('Running free-quota (atomic) migration…');
  try {
    await pool.query(migration);
    console.log('✓ free-quota migration completed.');
  } catch (err) {
    console.error('✗ free-quota migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
