// Weekly Dream Report notification — the opt-out flag.
//
// The report itself has existed since the Dream Report work; nothing pulls
// anyone back to it. This is that pull: once a week, a notification that says
// something true about the person's own dreams and opens the report.
//
// Default TRUE, deliberately. It is weekly, not daily, and it carries a real
// personal fact rather than a generic nudge — so it is opt-out rather than
// opt-in, unlike the morning reminder which interrupts you at a specific hour
// and is therefore off until asked for.
//
// It still sits behind the master push_enabled toggle, so turning notifications
// off turns this off too.
//
// Additive, idempotent.  RUN: node database/migrate_weekly_report.js
require('dotenv').config();
const pool = require('../src/config/database');

(async () => {
  try {
    await pool.query(`
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS weekly_report_enabled BOOLEAN NOT NULL DEFAULT true
    `);
    console.log('✓ users.weekly_report_enabled ready (default true)');

    // The weekly job asks "who is eligible" once per run. Without this it is a
    // full scan of every user, every week, forever.
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_users_weekly_report
        ON users (id) WHERE weekly_report_enabled = true AND push_enabled = true
    `);
    console.log('✓ idx_users_weekly_report ready');

    const t = (await pool.query(`
      SELECT COUNT(*) FILTER (WHERE weekly_report_enabled)::int AS on_count,
             COUNT(*)::int AS total FROM users`)).rows[0];
    console.log(`  ${t.on_count} of ${t.total} users have the weekly report on`);
  } catch (err) {
    console.error('✗ failed:', err.message);
    process.exit(1);
  } finally { await pool.end(); }
})();
