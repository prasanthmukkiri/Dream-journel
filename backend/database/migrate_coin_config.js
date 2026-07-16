// Admin-tunable coin economy: display fields on packs (label/badge/strikethrough
// price for discounts) + calculated default prices + a one-time signup bonus.
// Additive and idempotent.
//   RUN IT:  cd backend/database && node migrate_coin_config.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

// Prices below are 3x-ish the MEASURED cost (SD3.5 image = ₹6 ≈ 10 coins, so a
// coin costs us ~₹0.60; 3x ≈ ₹1.80/coin). Larger packs give a small volume
// discount but stay >=2.5x gross. The admin panel can change all of this.
const PACKS = [
  { pid: 'coins_30',   label: 'Starter',    coins: 30,  price: 4900,  original: null,  badge: null,          sort: 1 },
  { pid: 'coins_100',  label: 'Popular',    coins: 100, price: 16900, original: 19900, badge: 'POPULAR',     sort: 2 },
  { pid: 'coins_250',  label: 'Best Value', coins: 250, price: 39900, original: 49900, badge: 'BEST VALUE',  sort: 3 },
  { pid: 'coins_600',  label: 'Mega',       coins: 600, price: 89900, original: 119900, badge: 'BEST DEAL',  sort: 4 },
];

const migration = `
ALTER TABLE coin_packs ADD COLUMN IF NOT EXISTS label TEXT;
ALTER TABLE coin_packs ADD COLUMN IF NOT EXISTS badge TEXT;
ALTER TABLE coin_packs ADD COLUMN IF NOT EXISTS original_price_cents INTEGER;
`;

(async () => {
  console.log('Running coin-config migration…');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(migration);

    // Signup bonus (one-time, admin-tunable). Stored alongside the spend prices.
    await client.query(
      `INSERT INTO coin_prices (action, cost, active) VALUES ('signup_bonus', 30, true)
       ON CONFLICT (action) DO UPDATE SET cost = 30, active = true, updated_at = NOW()`
    );

    // Replace the pack set with the calculated defaults. Deactivate anything not
    // in the new list rather than deleting (old rows may be referenced by past
    // transactions for revenue reporting).
    const keepPids = PACKS.map((p) => p.pid);
    await client.query(
      "UPDATE coin_packs SET active = false WHERE platform = 'android' AND platform_product_id <> ALL($1)",
      [keepPids]
    );
    for (const p of PACKS) {
      await client.query(
        `INSERT INTO coin_packs (coin_amount, price_cents, currency, platform, platform_product_id, active, sort_order, label, badge, original_price_cents)
         VALUES ($1,$2,'INR','android',$3,true,$4,$5,$6,$7)
         ON CONFLICT (platform, platform_product_id) DO UPDATE SET
           coin_amount = EXCLUDED.coin_amount,
           price_cents = EXCLUDED.price_cents,
           active = true,
           sort_order = EXCLUDED.sort_order,
           label = EXCLUDED.label,
           badge = EXCLUDED.badge,
           original_price_cents = EXCLUDED.original_price_cents`,
        [p.coins, p.price, p.pid, p.sort, p.label, p.badge, p.original]
      );
    }
    await client.query('COMMIT');
    const { rows } = await client.query(
      "SELECT label, coin_amount, price_cents, badge FROM coin_packs WHERE active AND platform='android' ORDER BY sort_order"
    );
    console.log('✓ coin-config migration completed. Active packs:');
    rows.forEach((r) => {
      const perCoin = (r.price_cents / 100 / r.coin_amount).toFixed(2);
      console.log(`   ${(r.label || '').padEnd(11)} ${String(r.coin_amount).padStart(4)} coins  ₹${(r.price_cents / 100).toString().padStart(4)}  (₹${perCoin}/coin)`);
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('✗ coin-config migration failed:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
})();
