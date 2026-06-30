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

module.exports = { canonicalUsername, isReservedUsername, usernameChangeBlock, CHANGE_INTERVAL_DAYS };
