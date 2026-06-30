// Sets up readable Neon VIEWS so the whole dream-post model can be browsed in
// one place (full story text + author + likes + comments, all joined).
// Re-runnable (CREATE OR REPLACE).  RUN: node setup_neon_views.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

const sql = `
-- 1) Every dream post, fully readable (the main one) -------------------------
CREATE OR REPLACE VIEW v_dream_posts AS
SELECT
  d.created_at,
  u.username                                            AS author,
  d.title,
  d.transcript                                          AS story,          -- the full dream text
  CASE WHEN d.is_public THEN 'public' ELSE 'private' END AS visibility,
  d.score,
  d.like_count                                          AS likes,
  d.comment_count                                       AS comments,
  d.mood,
  (d.image_url IS NOT NULL)                             AS has_image,
  (d.video_url IS NOT NULL)                             AS has_video,
  d.image_url,
  d.video_url,
  d.id                                                  AS dream_id,
  u.id                                                  AS author_id
FROM dreams d
JOIN users u ON u.id = d.user_id;

-- 2) Every comment, readable, with which post it's on ------------------------
CREATE OR REPLACE VIEW v_dream_comments AS
SELECT
  c.created_at,
  u.username                                                       AS commenter,
  d.title                                                          AS on_post,
  c.content                                                        AS comment,
  CASE WHEN c.parent_comment_id IS NULL THEN 'top-level' ELSE 'reply' END AS kind,
  c.score,
  c.id                                                             AS comment_id,
  d.id                                                             AS dream_id
FROM comments c
JOIN users  u ON u.id = c.user_id
JOIN dreams d ON d.id = c.dream_id;

-- 3) Every vote / like, readable --------------------------------------------
CREATE OR REPLACE VIEW v_dream_votes AS
SELECT
  v.created_at,
  u.username                                            AS voter,
  v.target_type,
  CASE WHEN v.value = 1 THEN 'upvote (like)' ELSE 'downvote' END AS vote,
  COALESCE(d.title, '(on a comment)')                   AS on_post
FROM votes v
JOIN users u ON u.id = v.user_id
LEFT JOIN dreams d ON d.id = v.target_id AND v.target_type = 'post';

-- 4) Per-user activity summary ----------------------------------------------
CREATE OR REPLACE VIEW v_user_activity AS
SELECT
  u.username,
  COUNT(DISTINCT d.id)                                  AS dreams,
  COUNT(DISTINCT d.id) FILTER (WHERE d.is_public)       AS public_dreams,
  COUNT(DISTINCT d.id) FILTER (WHERE NOT d.is_public)   AS private_dreams,
  COUNT(DISTINCT c.id)                                  AS comments_made,
  COUNT(DISTINCT v.id)                                  AS votes_cast
FROM users u
LEFT JOIN dreams   d ON d.user_id = u.id
LEFT JOIN comments c ON c.user_id = u.id
LEFT JOIN votes    v ON v.user_id = u.id
GROUP BY u.username;
`;

(async () => {
  console.log('Creating Neon views…');
  try {
    await pool.query(sql);
    const views = ['v_dream_posts', 'v_dream_comments', 'v_dream_votes', 'v_user_activity'];
    for (const v of views) {
      const r = await pool.query(`SELECT COUNT(*)::int n FROM ${v}`);
      console.log(`  ✓ ${v}  (${r.rows[0].n} rows)`);
    }
    console.log('\nDone. In the Neon SQL Editor run:  SELECT * FROM v_dream_posts;');
  } catch (err) {
    console.error('✗ failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
