// Claim table for scheduled jobs, so exactly one API replica runs each job.
// Additive only.
//   RUN IT:  cd backend/database && node migrate_job_runs.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

// A row here means "some replica has claimed this run". The primary key is the
// guard: a second replica's INSERT hits the conflict and does nothing, so it
// knows it lost. run_key scopes the claim (usually a date), which also leaves a
// readable history of when each job actually fired.
const migration = `
CREATE TABLE IF NOT EXISTS job_runs (
  job_name   TEXT NOT NULL,
  run_key    TEXT NOT NULL,
  claimed_by TEXT,
  claimed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (job_name, run_key)
);
CREATE INDEX IF NOT EXISTS idx_job_runs_claimed ON job_runs(claimed_at DESC);
`;

(async () => {
  console.log('Running job-runs migration…');
  try {
    await pool.query(migration);
    console.log('✓ job-runs migration completed.');
  } catch (err) {
    console.error('✗ job-runs migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
