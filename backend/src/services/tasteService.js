// ─────────────────────────────────────────────────────────────────────────
//  Taste vector = L2-normalized mean of the embeddings of dreams the user
//  authored + liked (❤) + reacted "dreamt this" to + listened to past the
//  completion threshold. Stored on users.taste_vector. Recompute on those
//  events so the feed keeps steering toward what the viewer actually engages
//  with — the core "show me more of what I like" signal.
// ─────────────────────────────────────────────────────────────────────────
const feedConfig = require('../config/feedConfig');
const { hasKey, parseVector } = require('./embeddingService');
const logger = require('../config/logger');

const RECENT_CONTRIB_LIMIT = 100; // cap embeddings averaged, newest first

async function recomputeTasteVector(userId, pool) {
  if (!hasKey()) return;
  try {
    const { rows } = await pool.query(
      `SELECT d.embedding::text AS emb
       FROM dreams d
       WHERE d.embedding IS NOT NULL AND (
         d.user_id = $1
         OR d.id IN (SELECT dream_id FROM likes WHERE user_id = $1)
         OR d.id IN (SELECT dream_id FROM dreamt_this WHERE user_id = $1)
         OR d.id IN (SELECT dream_id FROM dream_plays WHERE user_id = $1 AND completed = true)
       )
       ORDER BY d.created_at DESC
       LIMIT ${RECENT_CONTRIB_LIMIT}`,
      [userId]
    );
    if (!rows.length) return;

    const dim = feedConfig.embedding.dimension;
    const mean = new Array(dim).fill(0);
    let n = 0;
    for (const r of rows) {
      const v = parseVector(r.emb);
      if (v && v.length === dim) { for (let i = 0; i < dim; i++) mean[i] += v[i]; n++; }
    }
    if (!n) return;
    for (let i = 0; i < dim; i++) mean[i] /= n;

    // L2 normalize
    const norm = Math.sqrt(mean.reduce((s, x) => s + x * x, 0)) || 1;
    const unit = mean.map(x => x / norm);

    await pool.query('UPDATE users SET taste_vector = $1::vector WHERE id = $2', [`[${unit.join(',')}]`, userId]);
  } catch (err) {
    // Column/table may not exist until migrate_feed.js is run — degrade quietly.
    logger.warn('recomputeTasteVector skipped', { error: err.message });
  }
}

module.exports = { recomputeTasteVector };
