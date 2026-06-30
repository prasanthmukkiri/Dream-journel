// Coins (virtual currency) system. Server is the only source of truth.
//  - wallets: fast-read balance cache (authoritative source is the ledger)
//  - transactions: append-only ledger (UPDATE blocked by trigger)
//  - coin_packs: purchasable packs (price in integer cents, never float)
//  - coin_prices: server-controlled spend costs + signup bonus
//  - purchase_receipts: IAP receipts, UNIQUE token = replay protection
// Additive + re-runnable.  RUN: node migrate_coins.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

const schema = `
CREATE TABLE IF NOT EXISTS wallets (
  user_id   UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance   INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coin_packs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coin_amount INTEGER NOT NULL CHECK (coin_amount > 0),
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  currency VARCHAR(3) NOT NULL DEFAULT 'USD',
  platform VARCHAR(10) NOT NULL DEFAULT 'android' CHECK (platform IN ('android','ios')),
  platform_product_id VARCHAR(120) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (platform, platform_product_id)
);

CREATE TABLE IF NOT EXISTS coin_prices (
  action  VARCHAR(40) PRIMARY KEY,
  cost    INTEGER NOT NULL CHECK (cost >= 0),
  active  BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(24) NOT NULL CHECK (type IN
    ('purchase','spend_contest','spend_generation','refund','admin_adjustment','signup_bonus')),
  amount INTEGER NOT NULL,                       -- signed: +credit / -debit
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  reference_id VARCHAR(80),
  platform_receipt_id VARCHAR(255),
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tx_user ON transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tx_type ON transactions(type);

CREATE TABLE IF NOT EXISTS purchase_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform VARCHAR(10) NOT NULL CHECK (platform IN ('android','ios')),
  product_id VARCHAR(120) NOT NULL,
  receipt_token TEXT NOT NULL,
  verification_status VARCHAR(16) NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending','verified','failed','consumed')),
  raw_response JSONB,
  transaction_id UUID REFERENCES transactions(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (platform, receipt_token)               -- replay protection
);

-- Append-only ledger: block any UPDATE so amounts/balances can never be altered.
CREATE OR REPLACE FUNCTION prevent_tx_update() RETURNS trigger AS $fn$
BEGIN
  RAISE EXCEPTION 'transactions ledger is append-only — UPDATE is not allowed';
END;
$fn$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS no_update_transactions ON transactions;
CREATE TRIGGER no_update_transactions BEFORE UPDATE ON transactions
  FOR EACH ROW EXECUTE FUNCTION prevent_tx_update();
`;

(async () => {
  console.log('Creating coins schema…');
  try {
    await pool.query(schema);

    // Server-controlled spend costs + signup bonus (idempotent upsert)
    await pool.query(`
      INSERT INTO coin_prices (action, cost) VALUES
        ('spend_generation_image', 10),
        ('spend_generation_video', 30),
        ('signup_bonus', 0)
      ON CONFLICT (action) DO NOTHING;`);

    // Starter Android pack catalog (price in cents)
    await pool.query(`
      INSERT INTO coin_packs (coin_amount, price_cents, currency, platform, platform_product_id, sort_order) VALUES
        (100,  99,   'USD', 'android', 'coins_100',  1),
        (550,  499,  'USD', 'android', 'coins_550',  2),
        (1200, 999,  'USD', 'android', 'coins_1200', 3),
        (2500, 1999, 'USD', 'android', 'coins_2500', 4)
      ON CONFLICT (platform, platform_product_id) DO NOTHING;`);

    // Backfill a wallet for every existing user
    const r = await pool.query(`
      INSERT INTO wallets (user_id)
      SELECT id FROM users ON CONFLICT (user_id) DO NOTHING;`);
    console.log(`  ✓ schema ready; backfilled ${r.rowCount} wallet(s); seeded prices + packs`);
  } catch (err) {
    console.error('✗ failed:', err.message);
    process.exit(1);
  } finally { await pool.end(); }
})();
