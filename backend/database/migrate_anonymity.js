// Privacy: anonymous posting + anonymous comments.
// Adds is_anonymous to dreams and comments. Votes stay anonymous at the API level
// (no endpoint reveals voters). Additive + re-runnable.  RUN: node migrate_anonymity.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

(async () => {
  console.log('Adding anonymity columns…');
  try {
    await pool.query(`
      ALTER TABLE dreams   ADD COLUMN IF NOT EXISTS is_anonymous BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE comments ADD COLUMN IF NOT EXISTS is_anonymous BOOLEAN NOT NULL DEFAULT false;
    `);
    console.log('  ✓ dreams.is_anonymous, comments.is_anonymous ready');
  } catch (err) {
    console.error('✗ failed:', err.message);
    process.exit(1);
  } finally { await pool.end(); }
})();
