// Web Push subscriptions — one row per browser (endpoint) a user has granted
// notification permission on. Mirrors how FCM tokens live on users.expo_push_token,
// but the web can have many endpoints per user (phone browser, laptop, etc.), so
// they get their own table. Delivery still respects users.push_enabled.
// Additive / idempotent.
//   RUN IT:  cd backend/database && node migrate_web_push.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const migration = `
CREATE TABLE IF NOT EXISTS web_push_subscriptions (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint   TEXT NOT NULL UNIQUE,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_web_push_user ON web_push_subscriptions(user_id);
`;

(async () => {
  console.log('Running web-push migration…');
  try {
    await pool.query(migration);
    const { rows } = await pool.query(
      "SELECT count(*) FROM information_schema.tables WHERE table_name = 'web_push_subscriptions'"
    );
    console.log('✓ web-push migration completed. table present:', rows[0].count === '1');
  } catch (err) {
    console.error('✗ web-push migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
