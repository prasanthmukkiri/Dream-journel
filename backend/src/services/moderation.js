// ─────────────────────────────────────────────────────────────────────────
//  Moderation helpers. getBlockedIds returns every user id the viewer has a
//  block relationship with (either direction), so feeds can exclude them.
//  Degrades to [] if the blocks table doesn't exist yet (pre-migration).
// ─────────────────────────────────────────────────────────────────────────
async function getBlockedIds(userId, pool) {
  try {
    const { rows } = await pool.query(
      `SELECT blocked_id AS id FROM blocks WHERE blocker_id = $1
       UNION
       SELECT blocker_id AS id FROM blocks WHERE blocked_id = $1`,
      [userId]
    );
    return rows.map(r => r.id);
  } catch (_) {
    return [];
  }
}

module.exports = { getBlockedIds };
