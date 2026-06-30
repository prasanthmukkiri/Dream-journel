// User privacy/preference toggles. Additive.
//   public_profile  - discoverable in search & on the map
//   show_in_feed    - your public dreams appear in others' feeds
//   allow_matches   - participate in dream matching / connections
//   (push_enabled already exists from migrate_push → drives the Notifications toggle)
// RUN IT:  cd backend/database && node migrate_prefs.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

(async () => {
  console.log('Running preferences migration…');
  try {
    await pool.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS public_profile BOOLEAN NOT NULL DEFAULT true;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS show_in_feed   BOOLEAN NOT NULL DEFAULT true;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS allow_matches  BOOLEAN NOT NULL DEFAULT true;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS push_enabled   BOOLEAN NOT NULL DEFAULT true;
    `);
    console.log('✓ Preferences migration completed.');
  } catch (err) {
    console.error('✗ Migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
