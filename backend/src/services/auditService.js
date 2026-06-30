// Records admin actions to admin_audit_log. Fail-safe: never throws into callers.
const isDevDB = !process.env.DATABASE_URL || process.env.DATABASE_URL.includes('[password]') || process.env.DATABASE_URL.includes('[project]');
const pool = isDevDB ? require('../config/devDatabase') : require('../config/database');

async function logAudit(admin, action, { targetType = null, targetId = null, detail = null } = {}) {
  try {
    await pool.query(
      `INSERT INTO admin_audit_log (admin_id, admin_username, action, target_type, target_id, detail)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [admin?.id || null, admin?.username || null, action, targetType, targetId ? String(targetId) : null, detail]
    );
  } catch (_) { /* auditing must never break the action it records */ }
}

module.exports = { logAudit };
