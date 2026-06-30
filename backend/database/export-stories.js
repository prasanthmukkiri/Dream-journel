// Builds a nice web page of every dream story (opens in your browser — no SQL,
// no Neon). Also (re)creates a simply-named `dream_stories` view in Neon.
// Run via the My-Dream-Stories.bat button in the project root.
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

(async () => {
  try {
    // A plainly-named Neon view so it's easy to find in the console
    await pool.query(`
      CREATE OR REPLACE VIEW dream_stories AS
      SELECT u.username AS author, d.title,
             d.transcript AS story,
             CASE WHEN d.is_public THEN 'public' ELSE 'private' END AS visibility,
             d.like_count AS likes, d.comment_count AS comments,
             d.image_url, d.created_at
      FROM dreams d JOIN users u ON u.id = d.user_id;`);

    const posts = await pool.query(`
      SELECT d.id, u.username AS author, d.title, d.transcript AS story,
             d.is_public, d.like_count, d.comment_count, d.image_url, d.video_url, d.created_at
      FROM dreams d JOIN users u ON u.id=d.user_id
      ORDER BY d.created_at DESC`);
    const comments = await pool.query(`
      SELECT c.dream_id, u.username AS who, c.content AS body, c.parent_comment_id
      FROM comments c JOIN users u ON u.id=c.user_id ORDER BY c.created_at`);
    const byDream = {};
    comments.rows.forEach((c) => { (byDream[c.dream_id] = byDream[c.dream_id] || []).push(c); });

    const cards = posts.rows.map((p) => {
      const cs = (byDream[p.id] || []).map((c) =>
        `<div class="cm${c.parent_comment_id ? ' reply' : ''}"><b>${esc(c.who)}</b>${c.parent_comment_id ? ' <span class="tag">reply</span>' : ''}: ${esc(c.body)}</div>`).join('');
      return `<div class="card">
        <div class="hd"><span class="vis ${p.is_public ? 'pub' : 'priv'}">${p.is_public ? 'PUBLIC' : 'PRIVATE'}</span>
          <h2>${esc(p.title)}</h2></div>
        <div class="meta">by ${esc(p.author)} · ♥ ${p.like_count} likes · 💬 ${p.comment_count} comments · ${new Date(p.created_at).toLocaleString()}</div>
        ${p.image_url ? `<img src="${esc(p.image_url)}" class="img"/>` : ''}
        <div class="story">${esc(p.story)}</div>
        ${cs ? `<div class="cmwrap"><div class="cmh">Comments</div>${cs}</div>` : ''}
      </div>`;
    }).join('\n');

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>My Dream Stories</title>
<style>
  body{background:#0e0a1a;color:#eee;font-family:Segoe UI,Arial,sans-serif;margin:0;padding:24px;}
  h1{color:#c4b5fd;text-align:center;}
  .sub{color:#8b8499;text-align:center;margin-bottom:24px;}
  .card{background:#1a1430;border:1px solid #2d2350;border-radius:16px;padding:20px;margin:0 auto 18px;max-width:760px;}
  .hd{display:flex;align-items:center;gap:10px;}
  h2{margin:0;font-size:20px;color:#fff;}
  .vis{font-size:10px;font-weight:800;padding:3px 8px;border-radius:20px;}
  .pub{background:#1e3a8a;color:#bfdbfe;} .priv{background:#7c2d12;color:#fed7aa;}
  .meta{color:#8b8499;font-size:13px;margin:6px 0 12px;}
  .img{max-width:100%;border-radius:12px;margin-bottom:12px;}
  .story{white-space:pre-wrap;line-height:1.6;font-size:15px;color:#e5e0f0;}
  .cmwrap{margin-top:16px;border-top:1px solid #2d2350;padding-top:12px;}
  .cmh{color:#a78bfa;font-weight:700;font-size:12px;letter-spacing:1px;margin-bottom:8px;}
  .cm{background:#221b3a;border-radius:10px;padding:8px 12px;margin-bottom:6px;font-size:14px;}
  .reply{margin-left:28px;border-left:2px solid #7c3aed;}
  .tag{font-size:10px;background:#7c3aed;padding:1px 6px;border-radius:8px;}
</style></head><body>
<h1>🌙 My Dream Stories</h1>
<div class="sub">${posts.rows.length} dreams · generated ${new Date().toLocaleString()}</div>
${cards}
</body></html>`;

    const out = path.join(__dirname, '..', '..', 'My-Dream-Stories.html');
    fs.writeFileSync(out, html, 'utf8');
    console.log('Wrote ' + out + ` (${posts.rows.length} stories)`);
  } catch (e) {
    console.error('ERROR:', e.message);
    process.exit(1);
  } finally { await pool.end(); }
})();
