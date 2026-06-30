// E2E test of the Razorpay verify→credit path (security-critical). Simulates a
// paid order by inserting a pending receipt, then exercises /razorpay/verify:
// correct signature credits once, replay is idempotent, tampered sig is rejected.
require('dotenv').config({ path: '../.env' });
const crypto = require('crypto');
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
const API = 'http://localhost:5000';
const SECRET = process.env.RAZORPAY_KEY_SECRET;

const j = async (path, { method = 'GET', token, body } = {}) => {
  const r = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await r.json(); } catch {}
  return { status: r.status, data };
};
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗', n); } };

(async () => {
  if (!SECRET) { console.log('RAZORPAY_KEY_SECRET not set — run backend with a test secret'); process.exit(1); }
  const login = await j('/api/auth/login', { method: 'POST', body: { email: 'webtest855472@echo.local', password: 'Test12345!' } });
  const token = login.data.accessToken;
  const userRow = await pool.query("SELECT id FROM users WHERE email='webtest855472@echo.local'");
  const userId = userRow.rows[0].id;

  const before = (await j('/api/coins/wallet', { token })).data.balance;
  const pack = (await pool.query('SELECT id, coin_amount FROM coin_packs WHERE active = true ORDER BY id LIMIT 1')).rows[0];

  // simulate a created order: pending web receipt
  const orderId = 'order_TEST_' + Date.now();
  const paymentId = 'pay_TEST_' + Date.now();
  await pool.query(`INSERT INTO purchase_receipts (user_id, platform, product_id, receipt_token, verification_status) VALUES ($1,'web',$2,$3,'pending')`, [userId, String(pack.id), orderId]);
  const sign = (oid, pid) => crypto.createHmac('sha256', SECRET).update(`${oid}|${pid}`).digest('hex');

  // 1) tampered signature → rejected, no credit
  let r = await j('/api/coins/razorpay/verify', { method: 'POST', token, body: { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: 'bad' } });
  ok('tampered signature rejected (400)', r.status === 400);

  // 2) valid signature → credits the pack amount
  r = await j('/api/coins/razorpay/verify', { method: 'POST', token, body: { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: sign(orderId, paymentId) } });
  ok('valid signature credits coins', r.status === 200 && r.data.balance === before + pack.coin_amount);
  ok('credited amount correct', r.data.credited === pack.coin_amount);

  // 3) replay same order → idempotent, no double credit
  r = await j('/api/coins/razorpay/verify', { method: 'POST', token, body: { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: sign(orderId, paymentId) } });
  ok('replay is idempotent (no double credit)', r.status === 200 && r.data.idempotent === true && r.data.balance === before + pack.coin_amount);

  // 4) unknown order → rejected
  r = await j('/api/coins/razorpay/verify', { method: 'POST', token, body: { razorpay_order_id: 'order_NOPE', razorpay_payment_id: paymentId, razorpay_signature: sign('order_NOPE', paymentId) } });
  ok('unknown order rejected (400)', r.status === 400);

  // 5) ledger recorded exactly one purchase for this payment
  const led = await pool.query("SELECT COUNT(*)::int n FROM transactions WHERE user_id=$1 AND platform_receipt_id=$2 AND type='purchase'", [userId, paymentId]);
  ok('exactly one ledger entry for the payment', led.rows[0].n === 1);

  // cleanup: remove the test purchase + receipt + reverse the credit so balance is clean
  await pool.query('DELETE FROM purchase_receipts WHERE receipt_token=$1', [orderId]);
  await pool.query("DELETE FROM transactions WHERE user_id=$1 AND platform_receipt_id=$2", [userId, paymentId]);
  await pool.query('UPDATE wallets SET balance = $1 WHERE user_id = $2', [before, userId]);

  console.log(`\n${pass} passed, ${fail} failed`);
  await pool.end();
  process.exit(fail ? 1 : 0);
})();
