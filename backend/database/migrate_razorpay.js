// Allow web (Razorpay) purchase receipts. purchase_receipts.platform originally
// only permitted android/ios. Re-runnable; finds the platform CHECK by definition.
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
(async () => {
  try {
    await pool.query(`
      DO $$
      DECLARE c text;
      BEGIN
        SELECT conname INTO c FROM pg_constraint
          WHERE conrelid = 'purchase_receipts'::regclass AND contype = 'c'
            AND pg_get_constraintdef(oid) ILIKE '%platform%';
        IF c IS NOT NULL THEN EXECUTE 'ALTER TABLE purchase_receipts DROP CONSTRAINT ' || quote_ident(c); END IF;
      END $$;
    `);
    await pool.query(`ALTER TABLE purchase_receipts ADD CONSTRAINT purchase_receipts_platform_chk CHECK (platform IN ('android','ios','web'));`);
    console.log('✓ purchase_receipts.platform now allows web');
  } catch (e) { console.error('✗', e.message); process.exit(1); }
  finally { await pool.end(); }
})();
