// Support conversation (session) helpers. A "session" is one continuous chat
// between a user and the team. An agent can END a session; the user's next
// message then opens a fresh one, and closed sessions become browsable history.
const isDevDB = !process.env.DATABASE_URL || process.env.DATABASE_URL.includes('[password]') || process.env.DATABASE_URL.includes('[project]');
const pool = isDevDB ? require('../config/devDatabase') : require('../config/database');

// The user's current OPEN session id, creating one if none is open. Used on
// every inbound message (user or admin) so it always lands in the live chat.
async function getOpenSessionId(userId) {
  const existing = await pool.query(
    `SELECT id FROM support_sessions WHERE user_id = $1 AND status = 'open' ORDER BY started_at DESC LIMIT 1`,
    [userId]
  );
  if (existing.rows[0]) return existing.rows[0].id;
  const created = await pool.query(
    `INSERT INTO support_sessions (user_id, status) VALUES ($1, 'open') RETURNING id`,
    [userId]
  );
  return created.rows[0].id;
}

// The current open session id WITHOUT creating one (null if the last chat is
// closed / there was never one). Drives the user's "is there a live chat?" view.
async function getCurrentSessionId(userId) {
  const { rows } = await pool.query(
    `SELECT id FROM support_sessions WHERE user_id = $1 AND status = 'open' ORDER BY started_at DESC LIMIT 1`,
    [userId]
  );
  return rows[0]?.id || null;
}

async function touchSession(sessionId) {
  await pool.query('UPDATE support_sessions SET last_message_at = NOW() WHERE id = $1', [sessionId]).catch(() => {});
}

// End the user's open chat. Returns the closed session id, or null if none open.
async function endOpenSession(userId, adminId) {
  const { rows } = await pool.query(
    `UPDATE support_sessions SET status = 'closed', ended_at = NOW(), ended_by = $2
      WHERE id = (SELECT id FROM support_sessions WHERE user_id = $1 AND status = 'open' ORDER BY started_at DESC LIMIT 1)
      RETURNING id`,
    [userId, adminId || null]
  );
  return rows[0]?.id || null;
}

module.exports = { getOpenSessionId, getCurrentSessionId, touchSession, endOpenSession };
