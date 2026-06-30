// Zero-SQL viewer for everything in the dream database.
// Easiest: just double-click  View-Dreams.bat  in the project root.
// Or from a terminal:
//   node view.js                  -> summary + every post (with full story), comments, likes
//   node view.js <username>       -> just that person's posts, comments, likes
//   node view.js "<post title>"   -> one post's full story + its comments + who liked it
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

const line = (c = '─') => console.log(c.repeat(72));
const fmt = (d) => new Date(d).toLocaleString();

async function showPost(p) {
  console.log(`\n"${p.title}"`);
  console.log(`   by ${p.author} · ${p.visibility} · ♥ ${p.likes} likes · 💬 ${p.comments} comments` +
    `${p.has_image ? ' · 🖼 image' : ''}${p.has_video ? ' · 🎬 video' : ''} · ${fmt(p.created_at)}`);
  console.log('   STORY:');
  console.log('   ' + String(p.story || '(empty)').replace(/\n/g, '\n   '));
  if (p.image_url) console.log('   image: ' + p.image_url);

  const c = await pool.query(
    `SELECT commenter, comment, kind FROM v_dream_comments WHERE dream_id=$1 ORDER BY created_at`, [p.dream_id]);
  if (c.rows.length) {
    console.log('   COMMENTS:');
    c.rows.forEach((x) => console.log(`     • ${x.commenter} (${x.kind}): ${x.comment}`));
  }
  const v = await pool.query(
    `SELECT voter, vote FROM v_dream_votes WHERE on_post=$1 ORDER BY created_at`, [p.title]);
  if (v.rows.length) {
    console.log('   LIKES/VOTES:');
    v.rows.forEach((x) => console.log(`     • ${x.voter}: ${x.vote}`));
  }
}

(async () => {
  try {
    const arg = process.argv.slice(2).join(' ').trim();

    // Single post by title?
    if (arg) {
      const byTitle = await pool.query(`SELECT * FROM v_dream_posts WHERE title ILIKE $1`, [`%${arg}%`]);
      const byUser  = await pool.query(`SELECT * FROM v_dream_posts WHERE author ILIKE $1 ORDER BY created_at DESC`, [arg]);

      if (byUser.rows.length) {
        line('═'); console.log(`POSTS BY ${arg.toUpperCase()} (${byUser.rows.length})`); line('═');
        for (const p of byUser.rows) await showPost(p);
      } else if (byTitle.rows.length) {
        line('═'); console.log(`MATCHING "${arg}"`); line('═');
        for (const p of byTitle.rows) await showPost(p);
      } else {
        console.log(`Nothing found for "${arg}".`);
      }
      return;
    }

    // Default: everything
    const act = await pool.query(`SELECT username, dreams, public_dreams, private_dreams, comments_made, votes_cast
                                  FROM v_user_activity WHERE dreams > 0 OR comments_made > 0 OR votes_cast > 0
                                  ORDER BY dreams DESC`);
    line('═'); console.log('WHO POSTED WHAT (active users)'); line('═');
    console.table(act.rows);

    const posts = await pool.query(`SELECT * FROM v_dream_posts ORDER BY created_at DESC`);
    line('═'); console.log(`ALL DREAM POSTS (${posts.rows.length})`); line('═');
    for (const p of posts.rows) await showPost(p);
    console.log('');
  } catch (e) {
    console.error('ERROR:', e.message);
  } finally {
    await pool.end();
  }
})();
