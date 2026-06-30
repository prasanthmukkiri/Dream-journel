// Payment-security hardening: make it impossible — at the DB level — to credit
// the same purchase/payment receipt twice, even if app logic ever had a bug.
// Refunds/spends have a NULL receipt id, so they're unaffected. Re-runnable.
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
(async () => {
  try {
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS uniq_tx_receipt
      ON transactions (platform_receipt_id) WHERE platform_receipt_id IS NOT NULL;`);
    console.log('✓ unique index on transactions.platform_receipt_id (no double-credit)');
  } catch (e) { console.error('✗', e.message); process.exit(1); }
  finally { await pool.end(); }
})();
