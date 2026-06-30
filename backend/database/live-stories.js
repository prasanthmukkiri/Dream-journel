// Live, self-updating dashboard of every dream story (public + private).
// Starts a tiny local web server; the page polls every 4s and refreshes itself,
// so new posts appear automatically — no clicking, no SQL.
// Launch via  Live-Dream-Stories.bat  in the project root. Uses only built-ins + pg.
require('dotenv').config({ path: '../.env' });
const http = require('http');
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
const PORT = 4545;

async function getData() {
  const [posts, comments, likes] = await Promise.all([
    pool.query(`SELECT d.id, u.username AS author, d.title, d.transcript AS story, d.is_public,
                       d.like_count, d.comment_count, d.image_url, d.created_at
                FROM dreams d JOIN users u ON u.id=d.user_id ORDER BY d.created_at DESC`),
    pool.query(`SELECT c.dream_id, u.username AS who, c.content AS body, c.parent_comment_id
                FROM comments c JOIN users u ON u.id=c.user_id ORDER BY c.created_at`),
    pool.query(`SELECT v.target_id, u.username AS who FROM votes v JOIN users u ON u.id=v.user_id
                WHERE v.target_type='post' AND v.value=1`),
  ]);
  return { posts: posts.rows, comments: comments.rows, likes: likes.rows, at: new Date().toISOString() };
}

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Live Dream Stories</title>
<style>
 body{background:#0e0a1a;color:#eee;font-family:Segoe UI,Arial,sans-serif;margin:0;padding:20px;}
 .top{position:sticky;top:0;background:#0e0a1a;padding:8px 0 14px;text-align:center;border-bottom:1px solid #2d2350;margin-bottom:18px;}
 h1{color:#c4b5fd;margin:0;}
 .live{display:inline-flex;align-items:center;gap:6px;color:#34d399;font-size:13px;margin-top:6px;}
 .dot{width:9px;height:9px;border-radius:50%;background:#34d399;animation:pulse 1.4s infinite;}
 @keyframes pulse{0%,100%{opacity:1}50%{opacity:.3}}
 .card{background:#1a1430;border:1px solid #2d2350;border-radius:16px;padding:18px;margin:0 auto 16px;max-width:760px;}
 .hd{display:flex;align-items:center;gap:10px;}
 h2{margin:0;font-size:19px;color:#fff;}
 .vis{font-size:10px;font-weight:800;padding:3px 8px;border-radius:20px;}
 .pub{background:#1e3a8a;color:#bfdbfe;} .priv{background:#7c2d12;color:#fed7aa;}
 .meta{color:#8b8499;font-size:13px;margin:6px 0 10px;}
 .img{max-width:100%;border-radius:12px;margin-bottom:10px;}
 .story{white-space:pre-wrap;line-height:1.55;font-size:15px;color:#e5e0f0;}
 .cmwrap{margin-top:14px;border-top:1px solid #2d2350;padding-top:10px;}
 .cmh{color:#a78bfa;font-weight:700;font-size:12px;letter-spacing:1px;margin-bottom:6px;}
 .cm{background:#221b3a;border-radius:10px;padding:7px 11px;margin-bottom:5px;font-size:14px;}
 .reply{margin-left:26px;border-left:2px solid #7c3aed;}
 .new{animation:flash 2s ease;}
 @keyframes flash{0%{box-shadow:0 0 0 2px #34d399;}100%{box-shadow:none;}}
</style></head><body>
<div class="top"><h1>🌙 Live Dream Stories</h1>
  <div class="live"><span class="dot"></span><span id="status">connecting…</span></div></div>
<div id="list"></div>
<script>
let known = new Set();
const esc = s => (s==null?'':String(s)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
async function tick(){
  try{
    const d = await (await fetch('/data')).json();
    const cmts = {}; d.comments.forEach(c=>{(cmts[c.dream_id]=cmts[c.dream_id]||[]).push(c);});
    const likes = {}; d.likes.forEach(l=>{(likes[l.target_id]=likes[l.target_id]||[]).push(l.who);});
    document.getElementById('list').innerHTML = d.posts.map(p=>{
      const cs = (cmts[p.id]||[]).map(c=>'<div class="cm'+(c.parent_comment_id?' reply':'')+'"><b>'+esc(c.who)+'</b>'+(c.parent_comment_id?' (reply)':'')+': '+esc(c.body)+'</div>').join('');
      const lk = likes[p.id]?(' · 👍 '+likes[p.id].map(esc).join(', ')):'';
      const isNew = !known.has(p.id);
      return '<div class="card'+(isNew&&known.size?' new':'')+'">'
        +'<div class="hd"><span class="vis '+(p.is_public?'pub':'priv')+'">'+(p.is_public?'PUBLIC':'PRIVATE')+'</span><h2>'+esc(p.title)+'</h2></div>'
        +'<div class="meta">by '+esc(p.author)+' · ♥ '+p.like_count+' likes · 💬 '+p.comment_count+' comments'+lk+'</div>'
        +(p.image_url?'<img class="img" src="'+esc(p.image_url)+'">':'')
        +'<div class="story">'+esc(p.story)+'</div>'
        +(cs?'<div class="cmwrap"><div class="cmh">COMMENTS</div>'+cs+'</div>':'')
        +'</div>';
    }).join('');
    d.posts.forEach(p=>known.add(p.id));
    document.getElementById('status').textContent = d.posts.length+' dreams · auto-updating · last checked '+new Date().toLocaleTimeString();
  }catch(e){ document.getElementById('status').textContent='reconnecting…'; }
}
tick(); setInterval(tick, 4000);
</script></body></html>`;

const server = http.createServer(async (req, res) => {
  if (req.url.startsWith('/data')) {
    try { const d = await getData(); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); }
    catch (e) { res.writeHead(500); res.end(JSON.stringify({ error: e.message })); }
  } else {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(PAGE);
  }
});
server.listen(PORT, '127.0.0.1', () => {
  console.log('\n  Live Dream Stories running!');
  console.log('  Open this in your browser:  http://localhost:' + PORT);
  console.log('  It updates by itself every 4 seconds. Keep this window open.\n');
});
