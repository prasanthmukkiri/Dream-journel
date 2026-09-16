// Record whether a classifier actually looked at a dream before it published.
//
// Moderation fails open on purpose: a Groq outage must not stop every
// legitimate user posting, and report/block is the backstop. The problem was
// never the fail-open — it was that a fail-open looked exactly like a pass. When
// Groq decommissioned two models, both classifiers returned { safe: true } for
// about ten days, and afterwards there was no way to ask which content had gone
// out unreviewed. See services/aiModels.js for that incident.
//
// dreams.moderation_checked answers that question:
//   NULL   unknown — every row that predates this column
//   true   a classifier answered and passed it
//   false  published without a successful check (no key, API error, bad reply)
//
// Sweep query for a moderator after an outage:
//   SELECT id, user_id, title, created_at FROM dreams
//    WHERE is_public AND moderation_checked = false ORDER BY created_at DESC;
//
// Additive, idempotent, no backfill — history stays honestly NULL rather than
// being guessed at.  RUN: node database/migrate_moderation_checked.js
require('dotenv').config();
const pool = require('../src/config/database');

(async () => {
  try {
    await pool.query(`ALTER TABLE dreams ADD COLUMN IF NOT EXISTS moderation_checked BOOLEAN`);
    console.log('✓ dreams.moderation_checked ready (NULL = unknown, pre-column)');

    // Partial index: the only question ever asked of this column is "what
    // published unreviewed", which is a tiny slice of a growing table.
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_dreams_unmoderated
        ON dreams (created_at DESC)
       WHERE is_public = true AND moderation_checked = false`);
    console.log('✓ idx_dreams_unmoderated ready');

    const t = (await pool.query(`
      SELECT COUNT(*) FILTER (WHERE moderation_checked IS NULL)::int AS unknown,
             COUNT(*) FILTER (WHERE moderation_checked)::int AS checked,
             COUNT(*) FILTER (WHERE moderation_checked = false)::int AS unchecked
        FROM dreams`)).rows[0];
    console.log(`  dreams: ${t.unknown} unknown (pre-column), ${t.checked} checked, ${t.unchecked} unchecked`);
  } catch (err) {
    console.error('✗ failed:', err.message);
    process.exit(1);
  } finally { await pool.end(); }
})();
