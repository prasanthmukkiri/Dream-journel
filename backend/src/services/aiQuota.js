// Daily AI generation quota — the cap that bounds what a single user can spend
// of the Stability budget in a day, and the free allowance that sits inside it.
//
// This lives here rather than in a route because more than one path generates an
// image: creating a dream, and regenerating the visual on an existing one. When
// the logic was inlined in the create route, the regenerate path shipped without
// it and walked straight around the cap.
const pool = require('../config/database');
const { getSettings } = require('./appSettings');
const { getPrice } = require('./coinService');

// How many AI generations this user gets per day: their admin-set override,
// else the app-wide default. 0 disables AI generation for them entirely.
const getAiDailyLimit = async (userId) => {
  const { rows } = await pool.query('SELECT ai_daily_limit FROM users WHERE id = $1', [userId]);
  const perUser = rows[0]?.ai_daily_limit;
  if (Number.isInteger(perUser) && perUser >= 0) return perUser;
  const settings = await getSettings().catch(() => ({}));
  const fallback = settings.default_ai_daily_limit;
  return Number.isInteger(fallback) && fallback >= 0 ? fallback : 50;
};

// Hand a claimed slot back when the generation never happened.
const releaseAiSlot = (userId) =>
  pool.query(
    'UPDATE ai_daily_usage SET count = GREATEST(count - 1, 0) WHERE user_id = $1 AND day = CURRENT_DATE',
    [userId]
  ).catch(() => {});

// Claim one generation for today. Returns { ok, nthToday, dailyLimit, error }.
//
// The claim is a single atomic statement, so the count it returns is this user's
// nth generation of the day — which is also what decides whether it falls inside
// the free allowance. The cap and the quota therefore read from one number and
// can never disagree.
//
// The `WHERE $2 > 0` on the insert is load-bearing: the DO UPDATE guard only
// runs on conflict, so without it the very first generation of the day would
// always be admitted — even for a user whose limit is 0.
const claimAiSlot = async (userId) => {
  const dailyLimit = await getAiDailyLimit(userId);
  const claim = await pool.query(
    `INSERT INTO ai_daily_usage (user_id, day, count)
     SELECT $1, CURRENT_DATE, 1 WHERE $2::int > 0
     ON CONFLICT (user_id, day) DO UPDATE SET count = ai_daily_usage.count + 1
     WHERE ai_daily_usage.count < $2::int
     RETURNING count`,
    [userId, dailyLimit]
  );
  if (claim.rows.length === 0) {
    return {
      ok: false,
      dailyLimit,
      error: dailyLimit <= 0
        ? 'AI generation is disabled for your account.'
        : `You've reached your daily AI limit of ${dailyLimit}. It resets tomorrow.`,
    };
  }
  return { ok: true, nthToday: claim.rows[0].count, dailyLimit };
};

// Is this generation covered by the free daily allowance? (0 = AI always costs
// coins.) Video is never free, so only image generations are ever covered.
const isFreeGeneration = async (nthToday, kind = 'image') => {
  if (kind !== 'image') return false;
  const freeLimit = (await getPrice('free_daily_image')) || 0;
  return nthToday <= freeLimit;
};

module.exports = { getAiDailyLimit, releaseAiSlot, claimAiSlot, isFreeGeneration };
