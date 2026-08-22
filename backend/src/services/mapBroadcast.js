// Live Dream Map pins.
//
// A dream is only ever a dot on the map under the exact conditions
// GET /api/dreams/map filters on: public, located, NOT anonymous, from a public
// profile, inside the 48-hour window. Rather than restate those rules here —
// where they could quietly drift out of step and start leaking anonymous or
// private dreams onto the globe — this re-reads the row through the same
// conditions and broadcasts only what the map query itself would have returned.
const pool = require('../config/database');
const { emitToAll } = require('../socket');

// Deliberately omits `mine`: that is per-viewer, and this one payload goes to
// everyone. Each client marks its own dot by comparing the username.
async function broadcastDreamPin(dreamId) {
  try {
    const { rows } = await pool.query(
      `SELECT d.id, d.lat, d.lng, d.mood, d.title, (d.emotions)[1] AS emotion, u.username
         FROM dreams d JOIN users u ON u.id = d.user_id
        WHERE d.id = $1
          AND d.is_public = true AND d.lat IS NOT NULL
          AND d.is_anonymous = false
          AND u.public_profile = true
          AND d.created_at > NOW() - INTERVAL '48 hours'`,
      [dreamId]
    );
    if (!rows[0]) return false;   // private, anonymous or unlocated — no dot exists
    emitToAll('dream:pin', rows[0]);
    return true;
  } catch (_) {
    return false;                 // the map is decoration — never break publishing
  }
}

module.exports = { broadcastDreamPin };
