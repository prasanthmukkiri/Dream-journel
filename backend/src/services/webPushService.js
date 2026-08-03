// ─────────────────────────────────────────────────────────────────────────
//  Web Push delivery (VAPID) — the browser equivalent of pushService's FCM.
//  Subscriptions live in web_push_subscriptions (many endpoints per user).
//  Safe no-op if VAPID keys aren't configured. Dead endpoints (404/410) are
//  pruned automatically. Delivery still respects users.push_enabled.
//
//  Configure on the server (generate once with `web-push generate-vapid-keys`):
//    VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto: or https URL)
//  The SAME public key must reach the browser — served via GET /api/push/vapid.
// ─────────────────────────────────────────────────────────────────────────
const webpush = require('web-push');
const logger = require('../config/logger');
const isDevDB = !process.env.DATABASE_URL || process.env.DATABASE_URL.includes('[password]') || process.env.DATABASE_URL.includes('[project]');
const pool = isDevDB ? require('../config/devDatabase') : require('../config/database');

const PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || '';
const PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
const SUBJECT = process.env.VAPID_SUBJECT || 'mailto:support@pravshi.com';

let webPushReady = false;
if (PUBLIC_KEY && PRIVATE_KEY) {
  try {
    webpush.setVapidDetails(SUBJECT, PUBLIC_KEY, PRIVATE_KEY);
    webPushReady = true;
    logger.info('Web Push (VAPID) initialized');
  } catch (e) { logger.error('Web Push init failed', { error: e.message }); }
}

function publicKey() { return PUBLIC_KEY; }

// Low-level: deliver one payload to an explicit list of subscription rows
// ({ endpoint, p256dh, auth }). Prunes endpoints the push service rejects.
async function sendToSubs(subs, { title, body, data }) {
  if (!webPushReady || !subs?.length) return { sent: 0 };
  const payload = JSON.stringify({ title, body, data: data || {} });
  const dead = [];
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payload,
        { TTL: 60 * 60 * 24 }
      );
      sent += 1;
    } catch (err) {
      // 404 = gone, 410 = unsubscribed → drop it. Other errors are transient.
      if (err.statusCode === 404 || err.statusCode === 410) dead.push(s.endpoint);
      else logger.warn('web push send failed', { status: err.statusCode, error: err.message });
    }
  }));
  if (dead.length) {
    pool.query('DELETE FROM web_push_subscriptions WHERE endpoint = ANY($1)', [dead]).catch(() => {});
  }
  return { sent };
}

// Send to one user's browsers (respects push_enabled, like FCM does).
async function webPushToUser(userId, payload) {
  if (!webPushReady) return { sent: 0 };
  try {
    const { rows } = await pool.query(
      `SELECT s.endpoint, s.p256dh, s.auth
         FROM web_push_subscriptions s
         JOIN users u ON u.id = s.user_id
        WHERE s.user_id = $1 AND u.push_enabled = true`,
      [userId]
    );
    return await sendToSubs(rows, payload);
  } catch (err) {
    logger.warn('webPushToUser failed', { error: err.message });
    return { sent: 0 };
  }
}

// Send to every subscribed browser (admin broadcast).
async function webPushToAll(payload) {
  if (!webPushReady) return { sent: 0 };
  try {
    const { rows } = await pool.query(
      `SELECT s.endpoint, s.p256dh, s.auth
         FROM web_push_subscriptions s
         JOIN users u ON u.id = s.user_id
        WHERE u.push_enabled = true`
    );
    return await sendToSubs(rows, payload);
  } catch (err) {
    logger.warn('webPushToAll failed', { error: err.message });
    return { sent: 0 };
  }
}

module.exports = { webPushReady, publicKey, webPushToUser, webPushToAll, sendToSubs };
