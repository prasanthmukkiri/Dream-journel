// ─────────────────────────────────────────────────────────────────────────
//  Username normalization + integrity helpers.
//
//  canonicalUsername() reduces a handle to a "skeleton" so that visually
//  confusable variants map to the same string. Uniqueness is enforced on the
//  canonical form (see users.username_canonical), which means john / j0hn /
//  j_o_h_n / John cannot all coexist.
// ─────────────────────────────────────────────────────────────────────────
// Visually-confusable folds. Conservative on purpose — only the characters a
// person could genuinely mistake for one another at a glance.
const CONFUSABLES = {
  '0': 'o',
  '1': 'l', 'i': 'l', '|': 'l',
  '5': 's', '$': 's',
  '3': 'e',
  '@': 'a',
};

/**
 * Reduce a username to its canonical skeleton for look-alike comparison.
 * Lowercases, strips accents, removes separators, folds confusable chars.
 */
function canonicalUsername(name) {
  if (!name) return '';
  let s = String(name)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // strip diacritics
    .replace(/[_.\-\s]/g, '');        // drop separators
  let out = '';
  for (const ch of s) out += CONFUSABLES[ch] || ch;
  return out;
}

/** True if the username (in canonical form) is a reserved/famous handle. */
function isReservedUsername(name) {
  // Lazy require to avoid a load-time circular dependency with the data file.
  const { RESERVED_CANONICAL } = require('../data/reservedUsernames');
  return RESERVED_CANONICAL.has(canonicalUsername(name));
}

// ── Format rules (shared with web + mobile clients) ───────────────────────────
// A handle is 3–20 chars of [a-z 0-9 _] and must contain at least one letter, so
// it can never be all-digits ("123456") or all-symbols ("____"). Kept in sync
// with web/src/lib/username.js and mobile/src/utils/username.js.
const USERNAME_MIN = 3;
const USERNAME_MAX = 20;

/** Lowercase, strip disallowed characters, and cap length — for live input. */
function sanitizeUsername(raw) {
  return String(raw || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, USERNAME_MAX);
}

/** Return a human-readable reason if invalid, or null if the handle is well-formed. */
function validateUsername(raw) {
  const u = String(raw || '').trim();
  if (u.length < USERNAME_MIN) return `Username must be at least ${USERNAME_MIN} characters`;
  if (u.length > USERNAME_MAX) return `Username must be ${USERNAME_MAX} characters or fewer`;
  if (!/^[a-z0-9_]+$/.test(u)) return 'Use lowercase letters, numbers and underscores only';
  if (!/[a-z]/.test(u)) return 'Username must include at least one letter';
  return null;
}

const CHANGE_INTERVAL_DAYS = 30;

/**
 * Given the last-change timestamp, return null if a change is allowed now,
 * or { allowedAt: Date, daysLeft: number } if still within the cooldown.
 */
function usernameChangeBlock(lastChangedAt) {
  if (!lastChangedAt) return null;
  const last = new Date(lastChangedAt).getTime();
  if (Number.isNaN(last)) return null;
  const allowedAt = new Date(last + CHANGE_INTERVAL_DAYS * 24 * 60 * 60 * 1000);
  if (Date.now() >= allowedAt.getTime()) return null;
  const daysLeft = Math.ceil((allowedAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
  return { allowedAt, daysLeft };
}

module.exports = {
  canonicalUsername, isReservedUsername, usernameChangeBlock, CHANGE_INTERVAL_DAYS,
  sanitizeUsername, validateUsername, USERNAME_MIN, USERNAME_MAX,
};
