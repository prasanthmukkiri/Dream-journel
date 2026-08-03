// ─────────────────────────────────────────────────────────────────────────
//  FCM push delivery via firebase-admin (Path B — no Expo account needed).
//  Tokens are native FCM device tokens (from getDevicePushTokenAsync on the app).
//  Safe no-op if Firebase isn't configured. Cleans up dead tokens automatically.
// ─────────────────────────────────────────────────────────────────────────
const logger = require('../config/logger');
const { getMessaging, fcmReady } = require('../config/firebase');
const isDevDB = !process.env.DATABASE_URL || process.env.DATABASE_URL.includes('[password]') || process.env.DATABASE_URL.includes('[project]');
const pool = isDevDB ? require('../config/devDatabase') : require('../config/database');

function chunk(arr, n) {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

// Low-level: send to an explicit list of FCM device tokens.
async function sendToTokens(tokens, { title, body, data }) {
  const valid = [...new Set((tokens || []).filter((t) => typeof t === 'string' && t.length > 20))];
  if (!fcmReady || !valid.length) return { sent: 0 };
  // FCM `data` values must all be strings.
  const strData = Object.fromEntries(Object.entries(data || {}).map(([k, v]) => [k, v == null ? '' : String(v)]));
  let sent = 0;
  const dead = [];
  for (const batch of chunk(valid, 500)) {
    try {
      const res = await getMessaging().sendEachForMulticast({
        tokens: batch,
        notification: { title, body },
        data: strData,
        android: { priority: 'high', notification: { sound: 'default', channelId: 'default' } },
      });
      sent += res.successCount;
      res.responses.forEach((r, i) => {
        const code = r.error?.code || '';
        if (!r.success && /not-registered|invalid-argument|invalid-registration/.test(code)) dead.push(batch[i]);
      });
    } catch (err) {
      logger.warn('FCM send threw', { error: err.message });
    }
  }
  if (dead.length) pool.query('UPDATE users SET expo_push_token = NULL WHERE expo_push_token = ANY($1)', [dead]).catch(() => {});
  return { sent };
}

// Web push runs alongside FCM from the same call sites, so every notification
// (follow, match, message, admin broadcast…) reaches both the app and the
// website. Loaded lazily + guarded so a web-push problem never breaks FCM.
function alsoWebPush(fn, ...args) {
  try { require('./webPushService')[fn](...args).catch(() => {}); } catch (_) {}
}

// Send to one user (looks up their token + push_enabled flag).
async function pushToUser(userId, payload) {
  alsoWebPush('webPushToUser', userId, payload); // fan out to their browsers too
  try {
    const { rows } = await pool.query(
      'SELECT expo_push_token FROM users WHERE id = $1 AND push_enabled = true',
      [userId]
    );
    const token = rows[0]?.expo_push_token;
    if (!token) return { sent: 0 };
    return await sendToTokens([token], payload);
  } catch (err) {
    logger.warn('pushToUser failed', { error: err.message });
    return { sent: 0 };
  }
}

// Send to everyone (used by admin broadcast).
async function pushToAll(payload) {
  alsoWebPush('webPushToAll', payload); // fan out to every subscribed browser too
  try {
    const { rows } = await pool.query(
      "SELECT expo_push_token FROM users WHERE push_enabled = true AND expo_push_token IS NOT NULL"
    );
    return await sendToTokens(rows.map((r) => r.expo_push_token), payload);
  } catch (err) {
    logger.warn('pushToAll failed', { error: err.message });
    return { sent: 0 };
  }
}

module.exports = { sendToTokens, pushToUser, pushToAll };
