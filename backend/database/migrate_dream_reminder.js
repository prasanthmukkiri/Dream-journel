// Per-user morning reminder: "before it fades, what did you dream?"
//
// Why this exists. Measured 2026-09-16 on the real user base: 42% of people who
// sign up ever post a dream, 15% ever post a second, and 8 of 11 first dreams
// happened within an HOUR of signing up. Almost nobody has ever come back later
// to write their first. Every notification the app sends is REACTIVE — like,
// comment, follow, share, announcement — so nothing has ever asked a user to
// come back.
//
// For a dream journal that is fatal rather than merely unfortunate: dreams fade
// within a few minutes of waking, so a prompt that does not arrive at that
// moment is a dream that never gets written, and a habit that never forms.
//
// ── Why half-hour slots ─────────────────────────────────────────────────
// reminder_minute is constrained to 0 or 30. That is not a UI shortcut — it is
// what lets the scheduler stay EVENT-DRIVEN. services/pushScheduler.js has a
// long comment explaining that its predecessor polled every 60 seconds and that
// alone kept Neon's compute permanently awake, because it never saw the 5 idle
// minutes it needs to autosuspend. Arbitrary per-user minutes would force the
// same polling. With 48 possible slots a day, the reminder scheduler can read
// the distinct set of slots once, arm a single timer for the next one, and
// otherwise leave the database alone.
//
// Times are IST, matching pushScheduler. Documented there and in
// utils/streak.js: the whole product currently assumes an Indian audience, and
// this is another place that needs a stored per-user timezone before it does not.
//
// Additive, idempotent, no backfill — reminders are off until a user opts in.
//   RUN: node database/migrate_dream_reminder.js
require('dotenv').config();
const pool = require('../src/config/database');

(async () => {
  try {
    await pool.query(`
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS reminder_enabled BOOLEAN NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS reminder_hour    SMALLINT NOT NULL DEFAULT 8,
        ADD COLUMN IF NOT EXISTS reminder_minute  SMALLINT NOT NULL DEFAULT 0
    `);
    console.log('✓ users.reminder_enabled / reminder_hour / reminder_minute ready');

    // Constraints rather than trust: an out-of-range hour would arm a timer for
    // a slot that never comes round, and the user would simply never be
    // reminded, silently.
    await pool.query(`
      DO $$ BEGIN
        ALTER TABLE users ADD CONSTRAINT users_reminder_hour_ck
          CHECK (reminder_hour BETWEEN 0 AND 23);
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    `);
    await pool.query(`
      DO $$ BEGIN
        ALTER TABLE users ADD CONSTRAINT users_reminder_minute_ck
          CHECK (reminder_minute IN (0, 30));
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    `);
    console.log('✓ range constraints ready (hour 0-23, minute 0 or 30)');

    // The scheduler asks "who is due in this slot" every time it fires. Without
    // this it is a sequential scan of every user, every slot, forever.
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_users_reminder_slot
        ON users (reminder_hour, reminder_minute)
        WHERE reminder_enabled = true
    `);
    console.log('✓ idx_users_reminder_slot ready');

    const t = (await pool.query(`
      SELECT COUNT(*) FILTER (WHERE reminder_enabled)::int AS on_count,
             COUNT(*)::int AS total FROM users`)).rows[0];
    console.log(`  ${t.on_count} of ${t.total} users have a reminder enabled`);
  } catch (err) {
    console.error('✗ failed:', err.message);
    process.exit(1);
  } finally { await pool.end(); }
})();
