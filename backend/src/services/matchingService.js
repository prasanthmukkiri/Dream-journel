const pool = require('../config/database');
const logger = require('../config/logger');

// A match requires a strong symbol overlap: at least this fraction of the larger
// dream's symbols must be shared (and always across two DIFFERENT users).
const MIN_MATCH_SCORE = 0.85;

// Match a dream against other public dreams that share ≥2 symbols within the
// window. Writes dream_matches rows and notifies both sides. windowDays is
// configurable so a one-time backfill can match across all history.
const runDreamMatching = async (dreamId, symbols, windowDays = 30, notify = true) => {
  if (!symbols || symbols.length === 0) return;

  try {
    const mine = (await pool.query('SELECT user_id, title FROM dreams WHERE id = $1', [dreamId])).rows[0];
    if (!mine) return;

    const { rows } = await pool.query(
      `SELECT id, symbols, user_id
         FROM dreams
        WHERE id <> $1
          AND user_id <> $4
          AND is_public = true
          AND created_at > NOW() - make_interval(days => $3::int)
          AND symbols && $2::text[]`,
      [dreamId, symbols, windowDays, mine.user_id]
    );

    const matches = [];
    for (const other of rows) {
      const shared = symbols.filter((s) => other.symbols.includes(s));
      if (shared.length < 2) continue;
      const score = shared.length / Math.max(symbols.length, other.symbols.length);
      if (score < MIN_MATCH_SCORE) continue; // only strong (≥85%) matches
      matches.push({
        dream_id_2: other.id,
        other_user: other.user_id,
        similarity_score: parseFloat(score.toFixed(4)),
        matched_symbols: shared,
      });
    }
    if (matches.length === 0) return;

    const values = matches.map((_, i) => `(gen_random_uuid(), $${i * 4 + 1}, $${i * 4 + 2}, $${i * 4 + 3}, $${i * 4 + 4})`).join(', ');
    const params = matches.flatMap((m) => [dreamId, m.dream_id_2, m.similarity_score, m.matched_symbols]);
    await pool.query(
      `INSERT INTO dream_matches (id, dream_id_1, dream_id_2, similarity_score, matched_symbols)
       VALUES ${values} ON CONFLICT DO NOTHING`,
      params
    );

    if (!notify) return matches.length; // backfill: create matches without notifying

    // Notify each matched dreamer, and give the poster one summary.
    const push = require('./pushService');
    for (const m of matches) {
      const symText = m.matched_symbols.slice(0, 2).join(', ');
      await pool.query(
        `INSERT INTO notifications (user_id, actor_id, type, dream_id, message) VALUES ($1,$2,'match',$3,$4)`,
        [m.other_user, mine.user_id, dreamId, `Someone else dreamt about ${symText} — you matched!`]
      ).catch(() => {});
      push.pushToUser(m.other_user, { title: 'Dream match ✨', body: `You matched on ${symText}`, data: { type: 'match', from: mine.user_id } }).catch(() => {});
    }
    await pool.query(
      `INSERT INTO notifications (user_id, actor_id, type, dream_id, message) VALUES ($1,$2,'match',$3,$4)`,
      [mine.user_id, matches[0].other_user, dreamId,
       `Your dream matched ${matches.length} ${matches.length === 1 ? 'dreamer' : 'dreamers'} ✨`]
    ).catch(() => {});

    return matches.length;
  } catch (err) {
    logger.error('Dream matching failed', { error: err.message, dreamId });
  }
};

module.exports = { runDreamMatching };
