// Admin audit log + comment moderation. Additive.
//   - admin_audit_log : record of every admin action
//   - reports.comment_id : lets users report comments (not just dreams)
// RUN IT:  cd backend/database && node migrate_admin2.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const migration = `
CREATE TABLE IF NOT EXISTS admin_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES admins(id) ON DELETE SET NULL,
  admin_username VARCHAR(50),
  action VARCHAR(60) NOT NULL,
  target_type VARCHAR(30),
  target_id TEXT,
  detail TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON admin_audit_log(created_at DESC);

ALTER TABLE reports ADD COLUMN IF NOT EXISTS comment_id UUID REFERENCES comments(id) ON DELETE CASCADE;
`;

(async () => {
  console.log('Running admin audit + comment-moderation migration…');
  try {
    await pool.query(migration);
    console.log('✓ Migration completed.');
  } catch (err) {
    console.error('✗ Migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
