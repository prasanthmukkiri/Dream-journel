// ── Coin service — the ONLY place coin balances change. ──────────────────────
// Every movement: locks the wallet row (FOR UPDATE), checks/derives the new
// balance, writes one immutable ledger row, updates the wallet — all inside one
// DB transaction. Costs/amounts are looked up server-side; the client's claimed
// amount is never trusted.
const pool = require('../config/database');

class CoinError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// Server-controlled spend cost for an action (e.g. 'spend_generation_image').
async function getPrice(action) {
  const r = await pool.query('SELECT cost FROM coin_prices WHERE action = $1 AND active = true', [action]);
  return r.rows[0] ? r.rows[0].cost : null;
}

async function getBalance(userId) {
  const r = await pool.query('SELECT balance FROM wallets WHERE user_id = $1', [userId]);
  return r.rows[0] ? r.rows[0].balance : 0;
}

async function ensureWallet(client, userId) {
  await client.query('INSERT INTO wallets (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [userId]);
}

// Debit coins for an action. Cost is resolved server-side from `action`.
// `inTxAction(client, ctx)` (optional) runs inside the SAME transaction so a
// fast DB-local deliverable (e.g. a contest_entry row) can't diverge from the debit.
async function spendCoins({ userId, action, txType = 'spend_generation', referenceId = null, metadata = null, inTxAction = null }) {
  const cost = await getPrice(action);
  if (cost == null) throw new CoinError('PRICE_UNAVAILABLE', `No active price for "${action}"`);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await ensureWallet(client, userId);
    const w = await client.query('SELECT balance FROM wallets WHERE user_id = $1 FOR UPDATE', [userId]);
    const balance = w.rows[0].balance;
    if (balance < cost) { await client.query('ROLLBACK'); throw new CoinError('INSUFFICIENT', 'Not enough coins'); }

    const newBalance = balance - cost;
    const tx = await client.query(
      `INSERT INTO transactions (user_id, type, amount, balance_after, reference_id, metadata)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [userId, txType, -cost, newBalance, referenceId, metadata]
    );
    await client.query('UPDATE wallets SET balance = $1, updated_at = NOW() WHERE user_id = $2', [newBalance, userId]);

    let actionResult = null;
    if (inTxAction) actionResult = await inTxAction(client, { transactionId: tx.rows[0].id, cost, newBalance });

    await client.query('COMMIT');
    return { cost, balance: newBalance, transactionId: tx.rows[0].id, actionResult };
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    throw e;
  } finally { client.release(); }
}

// Credit coins (purchase / refund / admin_adjustment / signup_bonus).
// `amount` here is a SERVER-DERIVED value (pack coin_amount, prior debit, etc.) — never client input.
// Pass an existing `client` to join a caller's transaction (e.g. purchase verify).
async function creditCoins({ userId, type, amount, referenceId = null, platformReceiptId = null, metadata = null, client: extClient = null }) {
  if (!Number.isInteger(amount) || amount <= 0) throw new CoinError('BAD_AMOUNT', 'credit amount must be a positive integer');
  const client = extClient || await pool.connect();
  const owns = !extClient;
  try {
    if (owns) await client.query('BEGIN');
    await ensureWallet(client, userId);
    const w = await client.query('SELECT balance FROM wallets WHERE user_id = $1 FOR UPDATE', [userId]);
    const newBalance = w.rows[0].balance + amount;
    const tx = await client.query(
      `INSERT INTO transactions (user_id, type, amount, balance_after, reference_id, platform_receipt_id, metadata)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [userId, type, amount, newBalance, referenceId, platformReceiptId, metadata]
    );
    await client.query('UPDATE wallets SET balance = $1, updated_at = NOW() WHERE user_id = $2', [newBalance, userId]);
    if (owns) await client.query('COMMIT');
    return { balance: newBalance, transactionId: tx.rows[0].id };
  } catch (e) {
    if (owns) { try { await client.query('ROLLBACK'); } catch (_) {} }
    throw e;
  } finally { if (owns) client.release(); }
}

// Auto-refund a previous generation debit when delivery fails.
async function refund({ userId, amount, referenceId = null, metadata = null }) {
  return creditCoins({ userId, type: 'refund', amount, referenceId, metadata });
}

// Super-admin adjustment: signed (+ add / − remove), can't push balance below 0.
// Always ledgered as 'admin_adjustment'. `amount` is server-side admin input, not a user value.
async function adjustCoins({ userId, amount, by = null, reason = null }) {
  if (!Number.isInteger(amount) || amount === 0) throw new CoinError('BAD_AMOUNT', 'amount must be a non-zero integer');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await ensureWallet(client, userId);
    const w = await client.query('SELECT balance FROM wallets WHERE user_id = $1 FOR UPDATE', [userId]);
    const newBalance = w.rows[0].balance + amount;
    if (newBalance < 0) { await client.query('ROLLBACK'); throw new CoinError('INSUFFICIENT', 'Cannot deduct below zero'); }
    const tx = await client.query(
      `INSERT INTO transactions (user_id, type, amount, balance_after, metadata)
       VALUES ($1,'admin_adjustment',$2,$3,$4) RETURNING id`,
      [userId, amount, newBalance, { by, reason }]
    );
    await client.query('UPDATE wallets SET balance = $1, updated_at = NOW() WHERE user_id = $2', [newBalance, userId]);
    await client.query('COMMIT');
    return { balance: newBalance, transactionId: tx.rows[0].id };
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    throw e;
  } finally { client.release(); }
}

// One-time welcome bonus for a BRAND-NEW account.
//
// Correctness guarantees (this touches revenue — the guarantees matter more
// than the feature):
//   • ONE-TIME: platform_receipt_id = `signup_bonus:<userId>` is covered by the
//     unique index uniq_tx_receipt, so a second grant for the same user is a
//     hard DB conflict (23505) that we swallow — never a double credit.
//   • NEW USERS ONLY: this is called exclusively from account-creation paths,
//     right after the users row is inserted. Login and every other flow never
//     call it, so an existing user can never be granted retroactively.
//   • NON-BLOCKING: any failure (including "already granted") is swallowed so a
//     bonus problem can never stop a signup from succeeding.
//   • AMOUNT AT GRANT TIME: the amount is read from coin_prices when the account
//     is created, so an admin changing the bonus only affects FUTURE signups;
//     users already granted keep what they got and are never re-granted.
async function grantSignupBonus(userId) {
  try {
    const amount = await getPrice('signup_bonus');
    if (!Number.isInteger(amount) || amount <= 0) return { granted: false, amount: 0 };
    await creditCoins({
      userId,
      type: 'signup_bonus',
      amount,
      referenceId: 'signup_bonus',
      platformReceiptId: `signup_bonus:${userId}`, // idempotency lock
      metadata: { grantedAt: new Date().toISOString() },
    });
    return { granted: true, amount };
  } catch (e) {
    // 23505 = already granted (unique conflict); anything else = don't block signup.
    if (e && e.code !== '23505') {
      try { require('../config/logger').warn('signup bonus grant failed', { userId, error: e.message }); } catch (_) {}
    }
    return { granted: false, amount: 0 };
  }
}

// Integrity check: the wallet balance must equal the sum of the ledger.
async function reconcile(userId) {
  const r = await pool.query(
    `SELECT COALESCE((SELECT SUM(amount) FROM transactions WHERE user_id = $1), 0)::int AS ledger,
            COALESCE((SELECT balance FROM wallets WHERE user_id = $1), 0)::int AS wallet`,
    [userId]
  );
  const { ledger, wallet } = r.rows[0];
  return { ledger, wallet, ok: ledger === wallet };
}

module.exports = { CoinError, getPrice, getBalance, spendCoins, creditCoins, refund, adjustCoins, grantSignupBonus, reconcile };
