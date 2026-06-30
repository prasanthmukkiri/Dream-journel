// Guarantee every user has a wallet: a trigger creates one on user INSERT,
// regardless of which registration path (email, Google, phone, future ones).
// Re-runnable. RUN: node migrate_wallet_trigger.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

(async () => {
  console.log('Installing wallet auto-create trigger…');
  try {
    await pool.query(`
      CREATE OR REPLACE FUNCTION create_wallet_for_user() RETURNS trigger AS $fn$
      BEGIN
        INSERT INTO wallets (user_id) VALUES (NEW.id) ON CONFLICT (user_id) DO NOTHING;
        RETURN NEW;
      END;
      $fn$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_create_wallet ON users;
      CREATE TRIGGER trg_create_wallet AFTER INSERT ON users
        FOR EACH ROW EXECUTE FUNCTION create_wallet_for_user();
    `);
    const r = await pool.query('INSERT INTO wallets (user_id) SELECT id FROM users ON CONFLICT (user_id) DO NOTHING');
    const tot = await pool.query('SELECT (SELECT COUNT(*) FROM users)::int u, (SELECT COUNT(*) FROM wallets)::int w');
    console.log(`  ✓ trigger installed; backfilled ${r.rowCount} more; users=${tot.rows[0].u}, wallets=${tot.rows[0].w}`);
  } catch (err) { console.error('✗ failed:', err.message); process.exit(1); }
  finally { await pool.end(); }
})();
