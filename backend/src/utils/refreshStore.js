// ── Multi-device refresh tokens ─────────────────────────────────────────────
// A user can be signed in on many devices at once (web + Android + …). Each
// device gets its own refresh token identified by a unique `jti`, stored as an
// independent Redis key so logging in on one device never invalidates another.
//
// Uses only get/set/del so it works with both the dev in-memory Redis and the
// Upstash client. "Revoke all sessions" (password reset) bumps a per-user epoch
// embedded in every token, so all outstanding tokens fail validation at once
// without needing a key scan.
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const TTL = 30 * 24 * 60 * 60; // 30 days (seconds)
const newJti = () => crypto.randomBytes(16).toString('hex');
const jtiKey = (uid, jti) => `refresh:${uid}:${jti}`;
const epochKey = (uid) => `refreshEpoch:${uid}`;

async function getEpoch(redis, uid) {
  const e = await redis.get(epochKey(uid));
  return e ? Number(e) : 0;
}

// Issue a refresh token for a NEW device session (doesn't touch other devices).
async function issueRefresh(redis, uid) {
  const jti = newJti();
  const epoch = await getEpoch(redis, uid);
  const token = jwt.sign({ id: uid, jti, epoch }, process.env.JWT_REFRESH_SECRET, { expiresIn: '30d' });
  await redis.set(jtiKey(uid, jti), '1', { ex: TTL });
  return token;
}

// A presented token is valid only if its jti key is still live AND its epoch
// matches the user's current epoch (so password-reset invalidation wins).
async function isActive(redis, uid, decoded) {
  if (!decoded || !decoded.jti) return false;
  if ((decoded.epoch || 0) !== (await getEpoch(redis, uid))) return false;
  const v = await redis.get(jtiKey(uid, decoded.jti));
  return !!v;
}

// Rotate this device's token: kill the old jti, mint a fresh one (continuity
// for the same device; other devices are untouched).
async function rotateRefresh(redis, uid, oldJti) {
  if (oldJti) await redis.del(jtiKey(uid, oldJti)).catch(() => {});
  return issueRefresh(redis, uid);
}

// Log out ONE device.
async function revokeOne(redis, uid, jti) {
  if (jti) await redis.del(jtiKey(uid, jti)).catch(() => {});
}

// Log out ALL devices (e.g. after a password reset) by bumping the epoch.
async function revokeAll(redis, uid) {
  const e = await getEpoch(redis, uid);
  await redis.set(epochKey(uid), String(e + 1)); // no TTL — persists
}

module.exports = { issueRefresh, isActive, rotateRefresh, revokeOne, revokeAll, TTL };
