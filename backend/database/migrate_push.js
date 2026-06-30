// Push notifications: store each user's Expo push token. Additive.
// RUN IT:  cd backend/database && node migrate_push.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

(async () => {
  console.log('Running push-token migration…');
  try {
    await pool.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS expo_push_token TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS push_enabled BOOLEAN NOT NULL DEFAULT true;
    `);
    console.log('✓ Push-token migration completed.');
  } catch (err) {
    console.error('✗ Migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
