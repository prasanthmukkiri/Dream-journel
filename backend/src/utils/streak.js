// Dream streak: consecutive days on which a user recorded a dream.
//
// This lived as a raw UPDATE inside routes/dreams.js — the LEGACY create path.
// The app posts through /api/posts, which never touched it, so the streak never
// incremented for anyone using the shipped app: the highest streak any real user
// had ever reached was 1. The columns, the API fields and the styles all
// existed; only the increment was missing.
//
// It lives here now so both create paths call the same thing and cannot drift
// apart again.
//
// ── On dates and timezones ───────────────────────────────────────────────
// The day boundary is the SERVER's date (UTC on Railway), not the user's. That
// is a deliberate simplification, and it is safe for the current audience but
// not forever:
//
//   India (UTC+5:30) — the UTC day rolls over at 05:30 IST. Dreams get recorded
//   after waking, so two consecutive mornings land on two different UTC dates
//   and the streak behaves exactly as a user expects.
//
//   A US user (UTC-5) — the UTC day rolls over at 19:00 local. Someone posting
//   at 6pm Monday and 8pm Tuesday spans two UTC days-apart dates and would see
//   their streak break unfairly.
//
// Fixing that properly needs a stored per-user timezone, which users do not
// have yet. When Hallune has users outside India, store one and pass the local
// date in here — this function's shape does not need to change.

/**
 * Decide the next streak value. Pure, so the rule is testable without a DB.
 *
 * @param {string|Date|null} lastDreamDate  the user's previous last_dream_date
 * @param {string|Date}      today          the current server date
 * @param {number}           current        the user's current streak
 * @returns {number} the streak after recording a dream today
 */
function nextStreak(lastDreamDate, today, current) {
  const day = (d) => {
    if (!d) return null;
    const t = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(t.getTime())) return null;
    // Compare whole days in UTC so a time component can never shift the answer.
    return Math.floor(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) / 86400000);
  };

  const t = day(today);
  const l = day(lastDreamDate);
  const n = Number.isFinite(current) && current > 0 ? Math.floor(current) : 0;

  // No usable previous date (first ever dream, or a malformed row): today is
  // day one. Never 0 — the user did just record a dream.
  if (t === null || l === null) return 1;

  if (l === t) return n > 0 ? n : 1; // already recorded today: unchanged
  if (l === t - 1) return n + 1;     // recorded yesterday: continues
  if (l > t) return n > 0 ? n : 1;   // clock skew: never punish the user
  return 1;                          // a gap: starts again at one
}

/**
 * Record today's dream against the user's streak and return the new value.
 *
 * Best-effort by design: a streak is a nicety, and a failure here must never
 * fail the dream that was just created. Callers get null if it could not run.
 */
async function bumpStreak(pool, userId) {
  try {
    const { rows } = await pool.query(
      `UPDATE users SET dream_streak = CASE
          WHEN last_dream_date = CURRENT_DATE - INTERVAL '1 day' THEN dream_streak + 1
          WHEN last_dream_date = CURRENT_DATE THEN GREATEST(dream_streak, 1)
          ELSE 1
        END,
        last_dream_date = CURRENT_DATE
        WHERE id = $1
        RETURNING dream_streak, username`,
      [userId]
    );
    if (!rows[0]) return null;

    // GET /api/users/profile/:username caches its whole response in Redis for
    // 15 minutes, so without this the streak shown on a public profile stays
    // stale for up to a quarter of an hour after the dream that changed it —
    // measured: the database said 5 while the API kept answering 0.
    //
    // Invalidating here rather than at the call sites is the same reasoning
    // that moved the streak itself into this file: a second create path would
    // otherwise forget.
    try {
      const redis = require('../config/redis');
      await redis.del(`profile:${rows[0].username}`);
    } catch (_) { /* a stale card is not worth failing a dream over */ }

    return rows[0].dream_streak;
  } catch (_) {
    return null;
  }
}

module.exports = { nextStreak, bumpStreak };
