// The per-day AI counter now tracks EVERY generation (paid or free), not just
// free ones, because the daily cap applies to paying users too. Renames the old
// free_image_usage table so the name matches what it counts. Additive/idempotent.
//   RUN IT:  cd backend/database && node migrate_ai_daily_usage.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const migration = `
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'free_image_usage')
     AND NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ai_daily_usage') THEN
    ALTER TABLE free_image_usage RENAME TO ai_daily_usage;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS ai_daily_usage (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day     DATE NOT NULL DEFAULT CURRENT_DATE,
  count   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
`;

(async () => {
  console.log('Running ai-daily-usage migration…');
  try {
    await pool.query(migration);
    const { rows } = await pool.query(
      "SELECT count(*) FROM information_schema.tables WHERE table_name IN ('ai_daily_usage','free_image_usage')"
    );
    console.log('✓ ai-daily-usage migration completed. matching tables:', rows[0].count);
  } catch (err) {
    console.error('✗ ai-daily-usage migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
