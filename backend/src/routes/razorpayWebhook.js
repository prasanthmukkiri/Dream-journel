// ─────────────────────────────────────────────────────────────────────────
//  Razorpay webhook — the server-to-server safety net for coin purchases.
//
//  The synchronous /api/coins/razorpay/verify call (from the browser) is still
//  the primary credit path. This webhook catches the edge case where the user
//  paid but their browser died before that call finished. Both paths credit the
//  SAME purchase_receipts row (keyed by the Razorpay order id) under a row lock,
//  so whichever fires first credits and the other is a no-op — never a double.
//
//  Mounted in server.js with express.raw() BEFORE express.json(), so req.body is
//  the raw Buffer needed to verify Razorpay's HMAC signature.
//
//  Dashboard setup (Account that owns the LIVE keys):
//    URL     : https://api.pravshi.com/api/webhooks/razorpay
//    Events  : payment.captured   (order.paid is handled too, harmlessly)
//    Secret  : set the SAME value as RAZORPAY_WEBHOOK_SECRET on Railway
// ─────────────────────────────────────────────────────────────────────────
const express = require('express');
const router = express.Router();
const pool = require('../config/database');
const logger = require('../config/logger');
const { verifyWebhookSignature } = require('../services/razorpay');
const { creditCoins, CoinError } = require('../services/coinService');

// Credit coins for a captured payment — idempotent, amount-checked, atomic.
// Returns a short reason so the caller can decide the HTTP status. Only THROWS on
// transient failures (e.g. DB down) so Razorpay retries; permanent conditions
// (unknown order, amount mismatch) resolve to a skip that still ACKs 200.
async function creditFromPayment(payment) {
  const orderId = payment?.order_id;
  const paymentId = payment?.id;
  if (!orderId) return { skipped: 'no order_id' };

  // The order was recorded as a 'pending' receipt when the order was created.
  const recQ = await pool.query(
    `SELECT id, user_id, product_id, verification_status
       FROM purchase_receipts WHERE platform = 'web' AND receipt_token = $1`,
    [orderId]
  );
  const rec = recQ.rows[0];
  if (!rec) { logger.warn('Razorpay webhook: no receipt for order', { orderId }); return { skipped: 'no receipt' }; }
  if (rec.verification_status === 'consumed') return { idempotent: true }; // already credited elsewhere

  const packQ = await pool.query('SELECT id, coin_amount, price_cents FROM coin_packs WHERE id = $1', [rec.product_id]);
  const pack = packQ.rows[0];
  if (!pack) { logger.error('Razorpay webhook: pack missing', { productId: rec.product_id, orderId }); return { skipped: 'no pack' }; }

  // Defense-in-depth: the captured amount MUST equal the server-priced pack.
  if (Number(payment.amount) !== Number(pack.price_cents)) {
    logger.error('Razorpay webhook: amount mismatch — refusing credit', {
      orderId, paymentAmount: payment.amount, expected: pack.price_cents, userId: rec.user_id,
    });
    return { skipped: 'amount mismatch' };
  }

  // Credit once + consume the receipt, atomically. The FOR UPDATE re-check makes a
  // concurrent verify/webhook race safe: the loser sees 'consumed' and bails.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const lock = await client.query('SELECT verification_status FROM purchase_receipts WHERE id = $1 FOR UPDATE', [rec.id]);
    if (lock.rows[0]?.verification_status === 'consumed') {
      await client.query('COMMIT');
      return { idempotent: true };
    }
    const credit = await creditCoins({
      userId: rec.user_id, type: 'purchase', amount: pack.coin_amount,
      referenceId: pack.id, platformReceiptId: paymentId,
      metadata: { gateway: 'razorpay', orderId, paymentId, via: 'webhook' }, client,
    });
    await client.query(
      `UPDATE purchase_receipts SET verification_status = 'consumed', transaction_id = $1, raw_response = $2 WHERE id = $3`,
      [credit.transactionId, JSON.stringify({ paymentId, via: 'webhook' }), rec.id]
    );
    await client.query('COMMIT');
    logger.info('Razorpay webhook credited coins', { userId: rec.user_id, coins: pack.coin_amount, orderId, paymentId });
    return { credited: pack.coin_amount };
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    if (e instanceof CoinError) { logger.warn('Razorpay webhook: CoinError', { error: e.message, orderId }); return { skipped: e.message }; }
    throw e; // transient — let the caller 500 so Razorpay retries
  } finally {
    client.release();
  }
}

router.post('/', async (req, res) => {
  // req.body is a raw Buffer (express.raw). Verify the HMAC before trusting anything.
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8')
    : (typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));
  const signature = req.headers['x-razorpay-signature'];

  if (!process.env.RAZORPAY_WEBHOOK_SECRET) {
    logger.warn('Razorpay webhook hit but RAZORPAY_WEBHOOK_SECRET is not set — ignoring');
    return res.status(200).json({ received: true, ignored: 'not configured' });
  }
  if (!verifyWebhookSignature(raw, signature)) {
    logger.warn('Razorpay webhook: invalid signature');
    return res.status(400).json({ error: 'invalid signature' });
  }

  let event;
  try { event = JSON.parse(raw); } catch { return res.status(400).json({ error: 'invalid json' }); }

  try {
    if (event.event === 'payment.captured' || event.event === 'order.paid') {
      const payment = event.payload?.payment?.entity;
      if (payment) await creditFromPayment(payment);
    }
    // Any other event (refunds, failures, etc.) is acknowledged and ignored.
    return res.status(200).json({ received: true });
  } catch (err) {
    // Transient failure → 500 so Razorpay retries later (idempotency makes retries safe).
    logger.error('Razorpay webhook processing failed (will retry)', { error: err.message, event: event?.event });
    return res.status(500).json({ error: 'processing failed' });
  }
});

module.exports = router;
