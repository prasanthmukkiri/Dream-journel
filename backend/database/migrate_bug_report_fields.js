// Add reporter email + device string to bug reports.
//   RUN IT:  cd backend/database && node migrate_bug_report_fields.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

const migration = `
ALTER TABLE bug_reports ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE bug_reports ADD COLUMN IF NOT EXISTS device TEXT;
`;

(async () => {
  console.log('Running bug-report fields migration…');
  try {
    await pool.query(migration);
    console.log('✓ bug-report fields migration completed.');
  } catch (err) {
    console.error('✗ migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
