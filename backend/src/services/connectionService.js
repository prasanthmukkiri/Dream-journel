// ─────────────────────────────────────────────────────────────────────────
//  Dream connections: when a new dream matches another user's dream at
//  >= MATCH_THRESHOLD cosine similarity, open a pending mutual connection and
//  notify both users. Both must accept to unlock chat + a map arc.
// ─────────────────────────────────────────────────────────────────────────
const { toVectorLiteral } = require('./embeddingService');
const logger = require('../config/logger');

const MATCH_THRESHOLD = 0.90;

// Called after a new dream is embedded. embedding = number[] (or null).
async function maybeCreateConnection({ dreamId, userId, embedding, pool }) {
  if (!embedding) return;
  try {
    // Respect the new dreamer's "Allow Dream Matches" preference.
    const me = await pool.query('SELECT allow_matches FROM users WHERE id = $1', [userId]);
    if (me.rows[0] && me.rows[0].allow_matches === false) return;

    const lit = toVectorLiteral(embedding);
    // Nearest OTHER user's public, embedded dream (whose owner also allows matches)
    const { rows } = await pool.query(
      `SELECT d.id, d.user_id, 1 - (d.embedding <=> $1::vector) AS sim
       FROM dreams d
       JOIN users u ON u.id = d.user_id
       WHERE d.user_id <> $2 AND d.is_public = true AND d.embedding IS NOT NULL
         AND u.allow_matches = true
       ORDER BY d.embedding <=> $1::vector
       LIMIT 1`,
      [lit, userId]
    );
    const top = rows[0];
    if (!top || top.sim < MATCH_THRESHOLD) return;

    const otherUser = top.user_id;
    const otherDream = top.id;
    const score = Number(top.sim.toFixed(4));

    // Canonical ordering so (user_a,user_b) is stable & unique
    const aFirst = userId < otherUser;
    const user_a = aFirst ? userId : otherUser;
    const user_b = aFirst ? otherUser : userId;
    const dream_a = aFirst ? dreamId : otherDream;
    const dream_b = aFirst ? otherDream : dreamId;

    const ins = await pool.query(
      `INSERT INTO connections (user_a, user_b, dream_a, dream_b, score)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (user_a, user_b) DO NOTHING
       RETURNING id`,
      [user_a, user_b, dream_a, dream_b, score]
    );
    if (ins.rows.length === 0) return; // already connected/pending — don't re-notify

    const pct = Math.round(score * 100);
    // Notify both users (the "other" person is the actor in each notification)
    await pool.query(
      `INSERT INTO notifications (user_id, actor_id, type, message) VALUES
         ($1, $2, 'match_request', $3),
         ($2, $1, 'match_request', $4)`,
      [
        userId, otherUser, `You and a dreamer matched ${pct}% — tap to connect`,
        `A dreamer matched your dream ${pct}% — tap to connect`,
      ]
    );
    logger.info('Dream connection opened', { user_a, user_b, score });
  } catch (err) {
    // connections table may not exist until migrate_map.js runs — degrade quietly
    logger.warn('maybeCreateConnection skipped', { error: err.message });
  }
}

// True only if an ACCEPTED connection exists between the two users (chat gate).
async function areConnected(u1, u2, pool) {
  try {
    const { rows } = await pool.query(
      `SELECT 1 FROM connections
       WHERE status = 'accepted'
         AND ((user_a = $1 AND user_b = $2) OR (user_a = $2 AND user_b = $1))
       LIMIT 1`,
      [u1, u2]
    );
    return rows.length > 0;
  } catch (_) {
    return false;
  }
}

module.exports = { maybeCreateConnection, areConnected, MATCH_THRESHOLD };
