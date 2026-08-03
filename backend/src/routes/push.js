// Web Push subscription management. The browser registers a service worker,
// subscribes with the VAPID public key, and POSTs the resulting subscription
// here so the server can deliver notifications to it (see webPushService).
const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const pool = require('../config/database');
const logger = require('../config/logger');
const { authenticateToken } = require('../middleware/auth');
const { publicKey, webPushReady } = require('../services/webPushService');

router.use(authenticateToken);

// GET /api/push/vapid — the public key the browser needs to subscribe.
router.get('/vapid', (req, res) => {
  res.json({ key: publicKey(), enabled: webPushReady });
});

// POST /api/push/subscribe — save (or refresh) this browser's subscription.
router.post('/subscribe',
  [body('subscription').isObject(),
   body('subscription.endpoint').isString().isLength({ min: 10, max: 1000 }),
   body('subscription.keys.p256dh').isString().isLength({ min: 10, max: 500 }),
   body('subscription.keys.auth').isString().isLength({ min: 4, max: 500 })],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid subscription' });
    try {
      const { endpoint, keys } = req.body.subscription;
      const ua = (req.headers['user-agent'] || '').slice(0, 300);
      // Endpoint is unique: the same browser re-subscribing (or a different user
      // on it) updates the row so a subscription is only ever owned by one user.
      await pool.query(
        `INSERT INTO web_push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (endpoint) DO UPDATE
           SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh,
               auth = EXCLUDED.auth, user_agent = EXCLUDED.user_agent, last_seen = NOW()`,
        [req.user.id, endpoint, keys.p256dh, keys.auth, ua]
      );
      res.json({ ok: true });
    } catch (err) {
      logger.warn('push subscribe failed', { error: err.message });
      next(err);
    }
  }
);

// POST /api/push/unsubscribe — drop this browser's subscription.
router.post('/unsubscribe',
  [body('endpoint').isString().isLength({ min: 10, max: 1000 })],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid endpoint' });
    try {
      await pool.query(
        'DELETE FROM web_push_subscriptions WHERE endpoint = $1 AND user_id = $2',
        [req.body.endpoint, req.user.id]
      );
      res.json({ ok: true });
    } catch (err) { next(err); }
  }
);

module.exports = router;
