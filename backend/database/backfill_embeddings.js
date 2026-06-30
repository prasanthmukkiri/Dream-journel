// One-off: embed existing dreams + recompute taste vectors so For You works on
// current data. Run from the database/ dir:  node backfill_embeddings.js
require('dotenv').config({ path: '../.env' });
const pool = require('../src/config/database');
const { embedText, dreamEmbeddingText, toVectorLiteral } = require('../src/services/embeddingService');
const { recomputeTasteVector } = require('../src/services/tasteService');

(async () => {
  const { rows } = await pool.query(
    `SELECT id, title, transcript, symbols, themes, mood
     FROM dreams WHERE embedding IS NULL ORDER BY created_at DESC LIMIT 500`
  );
  console.log('Dreams needing embeddings:', rows.length);

  let ok = 0;
  for (const d of rows) {
    try {
      const vec = await embedText(dreamEmbeddingText(d));
      if (vec) {
        await pool.query('UPDATE dreams SET embedding = $1::vector WHERE id = $2', [toVectorLiteral(vec), d.id]);
        ok++;
      }
    } catch (e) {
      console.log('  skip', d.id, '-', e.message);
    }
    await new Promise(r => setTimeout(r, 120)); // gentle throttle for the free tier
  }
  console.log('Embedded:', ok, '/', rows.length);

  const users = await pool.query('SELECT DISTINCT user_id FROM dreams');
  for (const u of users.rows) {
    try { await recomputeTasteVector(u.user_id, pool); } catch (_) {}
  }
  console.log('Taste vectors recomputed for', users.rows.length, 'users');
  process.exit(0);
})().catch(e => { console.error('Backfill error:', e.message); process.exit(1); });
