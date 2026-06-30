// Admin TOTP 2FA: a secret + enabled flag per admin. Re-runnable.
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
(async () => {
  try {
    await pool.query(`
      ALTER TABLE admins ADD COLUMN IF NOT EXISTS totp_secret  VARCHAR(64);
      ALTER TABLE admins ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT false;
    `);
    console.log('✓ admins.totp_secret, admins.totp_enabled ready');
  } catch (e) { console.error('✗', e.message); process.exit(1); }
  finally { await pool.end(); }
})();
