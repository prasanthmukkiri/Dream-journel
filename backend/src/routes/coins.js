// ── Coins API. Server is the only source of truth for balances. ─────────────
// No endpoint here lets a client set/increment its own balance. Credits happen
// ONLY via verified purchases (or admin endpoints elsewhere). Every wallet
// touched is the authenticated user's own (req.user.id) — never a body user_id.
const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const pool = require('../config/database');
const redis = require('../config/redis');
const logger = require('../config/logger');
const { authenticateToken } = require('../middleware/auth');
const { purchaseLimiter } = require('../middleware/rateLimiter');
const { getSettings } = require('../services/appSettings');
const { getBalance, creditCoins, reconcile, getPrice, CoinError } = require('../services/coinService');
const { verifyAndroidPurchase, consumeAndroid, playConfigured, DEV_PURCHASES } = require('../services/playVerify');
const { razorpayConfigured, keyId: rpKeyId, createOrder: rpCreateOrder, fetchPayment: rpFetchPayment, verifyPaymentSignature } = require('../services/razorpay');

router.use(authenticateToken);

// GET /api/coins/wallet — the user's own balance (+ ledger reconciliation flag)
router.get('/wallet', async (req, res, next) => {
  try {
    const rc = await reconcile(req.user.id);
    if (!rc.ok) logger.error('WALLET RECONCILE MISMATCH', { userId: req.user.id, ...rc }); // alarm, never auto-fix
    res.json({ balance: rc.wallet, reconciled: rc.ok });
  } catch (err) { next(err); }
});

// GET /api/coins/packs — active purchasable packs (price is server-controlled)
router.get('/packs', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, coin_amount, price_cents, original_price_cents, currency, label, badge, platform, platform_product_id
       FROM coin_packs WHERE active = true AND platform = 'android' ORDER BY sort_order ASC`
    );
    res.json({ packs: rows });
  } catch (err) { next(err); }
});

// GET /api/coins/prices — server-controlled spend costs (so the UI can confirm "uses N coins")
router.get('/prices', async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT action, cost FROM coin_prices WHERE active = true');
    const prices = {};
    rows.forEach((r) => { prices[r.action] = r.cost; });
    res.json({ prices });
  } catch (err) { next(err); }
});

// GET /api/coins/ai-status — cost + free-quota remaining today (for the composer UI)
router.get('/ai-status', async (req, res, next) => {
  try {
    const [imgCost, vidCost, freeImg] = await Promise.all([
      getPrice('spend_generation_image'), getPrice('spend_generation_video'), getPrice('free_daily_image'),
    ]);
    // Read the SAME counter the claim uses (ai_daily_usage, per calendar day) —
    // counting dreams over a rolling 24h window showed "free left" that didn't
    // match what the composer would actually be charged.
    const [used, limitRow, settings] = await Promise.all([
      pool.query('SELECT count FROM ai_daily_usage WHERE user_id = $1 AND day = CURRENT_DATE', [req.user.id])
        .catch(() => ({ rows: [] })),
      pool.query('SELECT ai_daily_limit FROM users WHERE id = $1', [req.user.id]).catch(() => ({ rows: [] })),
      getSettings().catch(() => ({})),
    ]);
    const usedToday = used.rows[0]?.count || 0;
    const perUser = limitRow.rows[0]?.ai_daily_limit;
    const dailyLimit = Number.isInteger(perUser) && perUser >= 0
      ? perUser
      : (Number.isInteger(settings.default_ai_daily_limit) ? settings.default_ai_daily_limit : 50);
    const dailyRemaining = Math.max(0, dailyLimit - usedToday);

    res.json({
      // freeDaily 0 = AI strictly costs coins; the apps read this to decide
      // whether to show "free today" or the coin price.
      image: { cost: imgCost || 0, freeRemaining: Math.max(0, (freeImg || 0) - usedToday), freeDaily: freeImg || 0 },
      video: { cost: vidCost || 0, freeRemaining: 0, freeDaily: 0 },
      daily: { limit: dailyLimit, used: usedToday, remaining: dailyRemaining },
    });
  } catch (err) { next(err); }
});

// GET /api/coins/transactions — the user's own ledger (read-only history)
router.get('/transactions', async (req, res, next) => {
  try {
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const offset = Math.max(0, parseInt(req.query.cursor, 10) || 0);
    const { rows } = await pool.query(
      `SELECT id, type, amount, balance_after, reference_id, metadata, created_at
       FROM transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      [req.user.id]
    );
    res.json({ transactions: rows, nextCursor: rows.length === limit ? offset + limit : null });
  } catch (err) { next(err); }
});

// POST /api/coins/purchase — verify an IAP receipt server-side, then credit ONCE.
// Body: { productId, token }  (coin amount is taken from coin_packs, NOT the client)
router.post('/purchase', purchaseLimiter,
  [body('productId').isString().trim().isLength({ min: 1, max: 120 }),
   body('token').isString().trim().isLength({ min: 1, max: 4096 })],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid purchase payload' });

    const { productId, token } = req.body;
    const platform = 'android';
    try {
      // 1) Resolve the pack server-side (authoritative coin amount + price)
      const packQ = await pool.query(
        'SELECT id, coin_amount FROM coin_packs WHERE platform = $1 AND platform_product_id = $2 AND active = true',
        [platform, productId]
      );
      if (!packQ.rows[0]) return res.status(400).json({ error: 'Unknown product' });
      const pack = packQ.rows[0];

      // 2) Replay protection: claim this receipt token atomically (UNIQUE constraint).
      // Already-consumed tokens return idempotently, but 'failed'/'pending' rows are
      // RETRYABLE — otherwise a crash mid-verify (or Google's transient "Pending"
      // purchaseState, e.g. cash/UPI-later payments) would burn the token forever:
      // the user paid but coins could never be credited. Double-credit is prevented
      // by the FOR UPDATE consumed-recheck inside the credit transaction below.
      const claim = await pool.query(
        `INSERT INTO purchase_receipts (user_id, platform, product_id, receipt_token, verification_status)
         VALUES ($1,$2,$3,$4,'pending')
         ON CONFLICT (platform, receipt_token) DO NOTHING
         RETURNING id`,
        [req.user.id, platform, productId, token]
      );
      let receiptId = claim.rows[0]?.id;
      if (!receiptId) {
        const ex = await pool.query(
          'SELECT id, user_id, verification_status FROM purchase_receipts WHERE platform = $1 AND receipt_token = $2',
          [platform, token]
        );
        const r0 = ex.rows[0];
        if (!r0) return res.status(409).json({ error: 'Purchase is being processed. Try again.' });
        if (r0.user_id !== req.user.id) return res.status(400).json({ error: 'This purchase belongs to another account.' });
        if (r0.verification_status === 'consumed') {
          const balance = await getBalance(req.user.id);
          return res.json({ balance, idempotent: true }); // already credited
        }
        receiptId = r0.id; // 'failed' or stale 'pending' → retry verification
        await pool.query(`UPDATE purchase_receipts SET verification_status = 'pending' WHERE id = $1`, [receiptId]).catch(() => {});
      }

      // 3) Verify with Google (or the strictly-gated dev path).
      let verify;
      const isDevToken = DEV_PURCHASES && token.startsWith('dev_');
      if (isDevToken) {
        verify = { valid: true, orderId: `DEV-${Date.now()}`, raw: { dev: true } };
      } else {
        try {
          verify = await verifyAndroidPurchase({ productId, token });
        } catch (e) {
          await pool.query('UPDATE purchase_receipts SET verification_status = $1, raw_response = $2 WHERE id = $3',
            ['failed', JSON.stringify({ error: e.code || e.message }), receiptId]).catch(() => {});
          if (e.code === 'PLAY_NOT_CONFIGURED') {
            return res.status(503).json({ error: 'Purchases are not available yet.' });
          }
          throw e;
        }
      }
      if (!verify.valid) {
        await pool.query('UPDATE purchase_receipts SET verification_status = $1, raw_response = $2 WHERE id = $3',
          ['failed', JSON.stringify(verify.raw || {}), receiptId]).catch(() => {});
        return res.status(400).json({ error: 'Purchase could not be verified.' });
      }

      // 4) Credit once, atomically, and consume the receipt — all in one DB transaction.
      const client = await pool.connect();
      let newBalance;
      try {
        await client.query('BEGIN');
        // Lock the receipt and re-check under the lock — concurrent retries of the
        // same token serialize here, and the loser sees 'consumed' and bails.
        const lock = await client.query(
          'SELECT verification_status FROM purchase_receipts WHERE id = $1 FOR UPDATE', [receiptId]
        );
        if (lock.rows[0]?.verification_status === 'consumed') {
          await client.query('COMMIT');
          const balance = await getBalance(req.user.id);
          return res.json({ balance, idempotent: true });
        }
        const credit = await creditCoins({
          userId: req.user.id, type: 'purchase', amount: pack.coin_amount,
          referenceId: pack.id, platformReceiptId: verify.orderId, metadata: { productId }, client,
        });
        await client.query(
          `UPDATE purchase_receipts SET verification_status = 'consumed', transaction_id = $1, raw_response = $2 WHERE id = $3`,
          [credit.transactionId, JSON.stringify(verify.raw || {}), receiptId]
        );
        await client.query('COMMIT');
        newBalance = credit.balance;
      } catch (e) {
        try { await client.query('ROLLBACK'); } catch (_) {}
        throw e;
      } finally { client.release(); }

      // 5) Tell Google to consume the token so it can't be reused (best-effort, after commit).
      if (!isDevToken && playConfigured()) consumeAndroid({ productId, token });

      res.json({ balance: newBalance, credited: pack.coin_amount });
    } catch (err) {
      if (err instanceof CoinError) return res.status(400).json({ error: err.message });
      next(err);
    }
  }
);

// ─── Razorpay (web purchases) ───────────────────────────────────────────────
// POST /api/coins/razorpay/order — create a Razorpay order for a pack.
// The amount/coins come from coin_packs (server-priced), NEVER from the client.
router.post('/razorpay/order', purchaseLimiter,
  [body('packId').isString().trim().isLength({ min: 1, max: 64 })],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid pack' });
    if (!razorpayConfigured()) return res.status(503).json({ error: 'Payments are not available yet.' });
    try {
      const packQ = await pool.query(
        'SELECT id, coin_amount, price_cents, currency FROM coin_packs WHERE id = $1 AND active = true',
        [req.body.packId]
      );
      if (!packQ.rows[0]) return res.status(400).json({ error: 'Unknown pack' });
      const pack = packQ.rows[0];
      const currency = (pack.currency || 'INR').toUpperCase();

      const order = await rpCreateOrder({
        amount: pack.price_cents, // smallest unit (paise); server-controlled
        currency,
        // Razorpay caps receipt at 40 chars — keep it short; identity is in notes.
        receipt: `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
        notes: { userId: String(req.user.id), packId: String(pack.id), coins: String(pack.coin_amount) },
      });

      // Record a pending receipt keyed by the order id (replay protection + order→pack mapping).
      await pool.query(
        `INSERT INTO purchase_receipts (user_id, platform, product_id, receipt_token, verification_status)
         VALUES ($1,'web',$2,$3,'pending')
         ON CONFLICT (platform, receipt_token) DO NOTHING`,
        [req.user.id, String(pack.id), order.id]
      );

      res.json({ orderId: order.id, amount: pack.price_cents, currency, keyId: rpKeyId(), coins: pack.coin_amount, packId: pack.id });
    } catch (err) {
      if (err.code === 'RAZORPAY_NOT_CONFIGURED') return res.status(503).json({ error: 'Payments are not available yet.' });
      next(err);
    }
  }
);

// POST /api/coins/razorpay/verify — verify the checkout signature, then credit ONCE.
router.post('/razorpay/verify', purchaseLimiter,
  [body('razorpay_order_id').isString().trim().notEmpty(),
   body('razorpay_payment_id').isString().trim().notEmpty(),
   body('razorpay_signature').isString().trim().notEmpty()],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid payment payload' });
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    // 1) Cryptographically verify the payment belongs to our order (HMAC w/ key_secret).
    if (!verifyPaymentSignature({ orderId: razorpay_order_id, paymentId: razorpay_payment_id, signature: razorpay_signature })) {
      return res.status(400).json({ error: 'Payment verification failed.' });
    }

    // 2) Resolve our order/receipt + pack (server-side amount) — read, no lock yet.
    const recQ = await pool.query(
      `SELECT id, user_id, product_id, verification_status FROM purchase_receipts
       WHERE platform = 'web' AND receipt_token = $1`,
      [razorpay_order_id]
    );
    const rec0 = recQ.rows[0];
    if (!rec0 || rec0.user_id !== req.user.id) return res.status(400).json({ error: 'Order not found.' });
    if (rec0.verification_status === 'consumed') {
      const balance = await getBalance(req.user.id);
      return res.json({ balance, idempotent: true }); // already credited
    }
    const packQ0 = await pool.query('SELECT id, coin_amount, price_cents FROM coin_packs WHERE id = $1', [rec0.product_id]);
    const pack0 = packQ0.rows[0];
    if (!pack0) return res.status(400).json({ error: 'Pack missing.' });

    // 3) Defense-in-depth: confirm with Razorpay the payment actually CAPTURED for
    //    THIS order at the right amount. Done before the DB lock (no lock held over
    //    network I/O). A transient API failure falls back to the signature, which is
    //    already authoritative; a real mismatch is rejected.
    try {
      const payment = await rpFetchPayment(razorpay_payment_id);
      if (payment) {
        const okStatus = payment.status === 'captured';
        const okOrder = payment.order_id === razorpay_order_id;
        const okAmount = Number(payment.amount) === Number(pack0.price_cents);
        if (!okStatus || !okOrder || !okAmount) {
          logger.error('Razorpay payment mismatch — refusing credit', {
            paymentId: razorpay_payment_id, status: payment.status, order: payment.order_id,
            amount: payment.amount, expected: pack0.price_cents, userId: req.user.id,
          });
          return res.status(400).json({ error: 'Payment could not be verified.' });
        }
      }
    } catch (e) {
      logger.warn('Razorpay payment fetch failed; proceeding on signature', { error: e.message });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // 4) Lock the receipt for this order (idempotency + re-check under lock).
      const r = await client.query(
        `SELECT id, user_id, product_id, verification_status FROM purchase_receipts
         WHERE platform = 'web' AND receipt_token = $1 FOR UPDATE`,
        [razorpay_order_id]
      );
      const receipt = r.rows[0];
      if (!receipt || receipt.user_id !== req.user.id) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Order not found.' });
      }
      if (receipt.verification_status === 'consumed') {
        await client.query('COMMIT');
        const balance = await getBalance(req.user.id);
        return res.json({ balance, idempotent: true }); // already credited (race)
      }

      const pack = pack0;

      // 5) Credit once + consume the receipt, atomically.
      const credit = await creditCoins({
        userId: req.user.id, type: 'purchase', amount: pack.coin_amount,
        referenceId: pack.id, platformReceiptId: razorpay_payment_id,
        metadata: { gateway: 'razorpay', orderId: razorpay_order_id, paymentId: razorpay_payment_id }, client,
      });
      await client.query(
        `UPDATE purchase_receipts SET verification_status = 'consumed', transaction_id = $1, raw_response = $2 WHERE id = $3`,
        [credit.transactionId, JSON.stringify({ paymentId: razorpay_payment_id }), receipt.id]
      );
      await client.query('COMMIT');
      res.json({ balance: credit.balance, credited: pack.coin_amount });
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch (_) {}
      if (err instanceof CoinError) return res.status(400).json({ error: err.message });
      next(err);
    } finally { client.release(); }
  }
);

// POST /api/coins/checkout-handoff — mint a ONE-TIME link that opens the web coin
// store already signed in as this user. The Android app can't sell coins in-app,
// so a "buy coins" tap hands the purchase off to Razorpay on the website: the app
// calls this, then opens the returned URL in the device browser. The token is
// single-use, expires in 5 minutes, and only ever encodes the *authenticated*
// caller's id (never a client-supplied user) — see /api/auth/handoff for exchange.
router.post('/checkout-handoff',
  [body('packId').optional().isString().trim().isLength({ max: 64 })],
  async (req, res, next) => {
    try {
      const token = crypto.randomBytes(32).toString('base64url');
      await redis.set(`coinhandoff:${token}`, String(req.user.id), { ex: 300 });
      const webBase = (process.env.WEB_BASE_URL || 'https://hallune.pravshi.com').replace(/\/$/, '');
      const packParam = req.body.packId ? `&pack=${encodeURIComponent(String(req.body.packId))}` : '';
      res.json({ url: `${webBase}/pay?ho=${token}${packParam}`, expiresIn: 300 });
    } catch (err) { next(err); }
  }
);

module.exports = router;
