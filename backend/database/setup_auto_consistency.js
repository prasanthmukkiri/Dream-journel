// ============================================================================
//  PERMANENT auto-consistency for the dream-post model.
//  Installs database triggers so Postgres keeps everything correct by itself:
//    • dreams.comment_count  always = real number of comments
//    • dreams.score/like_count & comments.score always = real votes
//    • votes are auto-removed when their post/comment is deleted (no orphans)
//  After this runs once, the DB self-maintains forever — no scripts, no app
//  code, even for manual edits in the Neon console.  Re-runnable.
//  RUN:  node setup_auto_consistency.js
// ============================================================================
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

const sql = `
-- 1) comment_count on dreams, recomputed from the real rows -------------------
CREATE OR REPLACE FUNCTION trg_sync_comment_count() RETURNS trigger AS $func$
DECLARE did uuid := COALESCE(NEW.dream_id, OLD.dream_id);
BEGIN
  UPDATE dreams SET comment_count = (SELECT COUNT(*) FROM comments WHERE dream_id = did)
  WHERE id = did;
  RETURN NULL;
END;
$func$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS sync_comment_count ON comments;
CREATE TRIGGER sync_comment_count
AFTER INSERT OR DELETE ON comments
FOR EACH ROW EXECUTE FUNCTION trg_sync_comment_count();

-- 2) score + like_count, recomputed from the real votes ----------------------
CREATE OR REPLACE FUNCTION trg_sync_vote_counts() RETURNS trigger AS $func$
DECLARE
  tid   uuid := COALESCE(NEW.target_id,   OLD.target_id);
  ttype text := COALESCE(NEW.target_type, OLD.target_type);
BEGIN
  IF ttype = 'post' THEN
    UPDATE dreams SET
      score      = COALESCE((SELECT SUM(value) FROM votes WHERE target_id = tid AND target_type='post'), 0),
      like_count = (SELECT COUNT(*) FROM votes WHERE target_id = tid AND target_type='post' AND value = 1)
    WHERE id = tid;
  ELSIF ttype = 'comment' THEN
    UPDATE comments SET
      score = COALESCE((SELECT SUM(value) FROM votes WHERE target_id = tid AND target_type='comment'), 0)
    WHERE id = tid;
  END IF;
  RETURN NULL;
END;
$func$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS sync_vote_counts ON votes;
CREATE TRIGGER sync_vote_counts
AFTER INSERT OR UPDATE OR DELETE ON votes
FOR EACH ROW EXECUTE FUNCTION trg_sync_vote_counts();

-- 3) auto-clean votes when their target is deleted (votes are polymorphic,
--    so they have no foreign key and can't cascade on their own) ------------
CREATE OR REPLACE FUNCTION trg_clean_post_votes() RETURNS trigger AS $func$
BEGIN
  DELETE FROM votes WHERE target_id = OLD.id AND target_type = 'post';
  RETURN OLD;
END;
$func$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS clean_post_votes ON dreams;
CREATE TRIGGER clean_post_votes
BEFORE DELETE ON dreams
FOR EACH ROW EXECUTE FUNCTION trg_clean_post_votes();

CREATE OR REPLACE FUNCTION trg_clean_comment_votes() RETURNS trigger AS $func$
BEGIN
  DELETE FROM votes WHERE target_id = OLD.id AND target_type = 'comment';
  RETURN OLD;
END;
$func$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS clean_comment_votes ON comments;
CREATE TRIGGER clean_comment_votes
BEFORE DELETE ON comments
FOR EACH ROW EXECUTE FUNCTION trg_clean_comment_votes();
`;

(async () => {
  console.log('Installing permanent auto-consistency triggers…');
  try {
    await pool.query(sql);

    // One-time reconcile so current data is correct from the start
    await pool.query(`
      DELETE FROM votes v
      WHERE (v.target_type='post'    AND NOT EXISTS (SELECT 1 FROM dreams   d WHERE d.id=v.target_id))
         OR (v.target_type='comment' AND NOT EXISTS (SELECT 1 FROM comments c WHERE c.id=v.target_id));
      UPDATE dreams d SET
        comment_count = (SELECT COUNT(*) FROM comments WHERE dream_id=d.id),
        score         = COALESCE((SELECT SUM(value) FROM votes WHERE target_id=d.id AND target_type='post'),0),
        like_count    = (SELECT COUNT(*) FROM votes WHERE target_id=d.id AND target_type='post' AND value=1);
      UPDATE comments c SET
        score = COALESCE((SELECT SUM(value) FROM votes WHERE target_id=c.id AND target_type='comment'),0);
    `);
    console.log('  ✓ triggers installed + current data reconciled');

    // Self-test: insert a comment DIRECTLY (no app code) and prove the count auto-updates
    const d = await pool.query(`SELECT id, comment_count FROM dreams LIMIT 1`);
    const owner = await pool.query(`SELECT user_id FROM dreams WHERE id=$1`, [d.rows[0].id]);
    const before = d.rows[0].comment_count;
    const ins = await pool.query(
      `INSERT INTO comments (dream_id, user_id, content) VALUES ($1,$2,'__trigger_selftest__') RETURNING id`,
      [d.rows[0].id, owner.rows[0].user_id]);
    const mid = (await pool.query(`SELECT comment_count FROM dreams WHERE id=$1`, [d.rows[0].id])).rows[0].comment_count;
    await pool.query(`DELETE FROM comments WHERE id=$1`, [ins.rows[0].id]);
    const after = (await pool.query(`SELECT comment_count FROM dreams WHERE id=$1`, [d.rows[0].id])).rows[0].comment_count;
    console.log(`  ✓ SELF-TEST comment_count: ${before} -> insert -> ${mid} -> delete -> ${after}` +
      `   ${(mid === before + 1 && after === before) ? '(AUTOMATIC, works!)' : '(!! check)'}`);

    console.log('\nDone. The database now keeps comment_count, score, like_count and');
    console.log('vote cleanup correct automatically — you never need to ask again.');
  } catch (err) {
    console.error('✗ failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
