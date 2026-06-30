// Management team: internal admin<->management chat + tasks, and team reports.
// Management members are rows in `admins` with role = 'manager'.
// RUN IT:  cd backend/database && node migrate_management.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const migration = `
-- 1:1 internal chat between any two staff members (admins/managers), plus tasks.
CREATE TABLE IF NOT EXISTS internal_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID REFERENCES admins(id) ON DELETE SET NULL,
  recipient_id UUID REFERENCES admins(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  kind VARCHAR(10) NOT NULL DEFAULT 'message',   -- message | task
  task_status VARCHAR(12),                         -- null | open | done
  read_by_recipient BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_internal_pair ON internal_messages(sender_id, recipient_id, created_at);
CREATE INDEX IF NOT EXISTS idx_internal_recipient ON internal_messages(recipient_id, read_by_recipient);

-- Feature/bug reports raised by the management team to admins.
CREATE TABLE IF NOT EXISTS staff_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_admin_id UUID REFERENCES admins(id) ON DELETE SET NULL,
  reporter_username VARCHAR(50),
  type VARCHAR(12) NOT NULL DEFAULT 'feature',    -- feature | bug | other
  title VARCHAR(140),
  body TEXT NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'open',      -- open | in_progress | resolved
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_staff_reports_status ON staff_reports(status, created_at DESC);
`;

(async () => {
  console.log('Running management migration…');
  try {
    await pool.query(migration);
    console.log('✓ Management migration completed.');
  } catch (err) {
    console.error('✗ Migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
