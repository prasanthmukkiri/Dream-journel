// One-time cleanup + reconciliation of the votes wiring.
//   • removes orphan votes (target post/comment no longer exists)
//   • backfills like_count = number of upvotes on each post (legacy column was stuck at 0)
//   • re-syncs score on posts and comments from the votes rows
// Idempotent — safe to run more than once.  RUN: node migrate_vote_cleanup.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

(async () => {
  console.log('Running vote cleanup / reconciliation…');
  try {
    const orphans = await pool.query(`
      DELETE FROM votes v
      WHERE (v.target_type='post'    AND NOT EXISTS (SELECT 1 FROM dreams d   WHERE d.id=v.target_id))
         OR (v.target_type='comment' AND NOT EXISTS (SELECT 1 FROM comments c WHERE c.id=v.target_id))`);
    console.log(`  removed ${orphans.rowCount} orphan vote(s)`);

    await pool.query(`
      UPDATE dreams d SET
        score      = COALESCE((SELECT SUM(value) FROM votes WHERE target_id=d.id AND target_type='post'),0),
        like_count = (SELECT COUNT(*) FROM votes WHERE target_id=d.id AND target_type='post' AND value=1)`);
    console.log('  re-synced dreams.score + dreams.like_count');

    await pool.query(`
      UPDATE comments c SET
        score = COALESCE((SELECT SUM(value) FROM votes WHERE target_id=c.id AND target_type='comment'),0)`);
    console.log('  re-synced comments.score');

    console.log('✓ done.');
  } catch (err) {
    console.error('✗ failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
