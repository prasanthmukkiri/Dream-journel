// Repair the dreams whose AI analysis was lost to the Groq model outage.
//
// Between roughly 2026-08-19 and the model fix on 2026-08-29, Groq had
// decommissioned `llama-3.3-70b-versatile`. analyzeDream caught the resulting
// 404 and returned {}, so every dream posted in that window was stored with no
// symbols, no themes, no emotions, and mood silently defaulted to 'mysterious'
// (routes/posts.js). Those are real users' dreams from launch week.
//
// This re-runs the analysis with the current model and fills in what was lost.
//
// SCOPE: only rows with NO symbols at all, created on/after the outage start.
// The July seed cohort also has empty symbols but that is how it was seeded,
// not damage — it is deliberately excluded by the date bound.
//
// SAFE TO RE-RUN: the WHERE clause stops matching a row once it is repaired, so
// a second run finds nothing. A dream whose analysis fails is left untouched
// and reported, never written with partial data.
//
// The user's own `title` is never overwritten — several are hand-written by the
// dreamer ("The Night My Teeth Quit"), and replacing someone's words with a
// model's is not this script's business.
//
//   node database/repair_outage_analysis.js --dry-run   (default: shows changes only)
//   node database/repair_outage_analysis.js --apply     (writes)
require('dotenv').config();
const pool = require('../src/config/database');
const { analyzeDream } = require('../src/services/aiService');
const { embedText, dreamEmbeddingText, toVectorLiteral } = require('../src/services/embeddingService');

const OUTAGE_START = '2026-08-19';
const APPLY = process.argv.includes('--apply');

(async () => {
  const { rows } = await pool.query(
    `SELECT id, title, transcript, mood
       FROM dreams
      WHERE cardinality(symbols) = 0
        AND created_at::date >= DATE '${OUTAGE_START}'
      ORDER BY created_at`
  );

  console.log(`${APPLY ? 'APPLY' : 'DRY RUN'} — ${rows.length} dream(s) to repair\n`);
  let repaired = 0, failed = 0;

  for (const d of rows) {
    const label = JSON.stringify(String(d.title).slice(0, 44));
    let a;
    try {
      a = await analyzeDream(d.transcript);
    } catch (e) {
      failed++;
      console.log(`  SKIP  ${label} — analysis failed: ${e.message}`);
      continue;
    }

    const symbols = Array.isArray(a.symbols) ? a.symbols : [];
    const themes = Array.isArray(a.themes) ? a.themes : [];
    const emotions = Array.isArray(a.emotions) ? a.emotions : [];
    const mood = typeof a.mood === 'string' && a.mood.trim() ? a.mood.trim() : d.mood;

    // Nothing usable came back — leave the row exactly as it is rather than
    // rewriting it with another set of empties.
    if (!symbols.length) {
      failed++;
      console.log(`  SKIP  ${label} — analysis returned no symbols`);
      continue;
    }

    console.log(`  ${APPLY ? 'FIX ' : 'WOULD'}  ${label}`);
    console.log(`         mood ${JSON.stringify(d.mood)} -> ${JSON.stringify(mood)}`);
    console.log(`         symbols: ${JSON.stringify(symbols)}`);

    if (APPLY) {
      await pool.query(
        `UPDATE dreams SET symbols = $1, themes = $2, emotions = $3, mood = $4 WHERE id = $5`,
        [symbols, themes, emotions, mood, d.id]
      );
      // The embedding is built from title + mood + symbols + themes + transcript
      // (embeddingService.dreamEmbeddingText), so it was computed from a thinner
      // text than it should have been. Recompute it now the analysis is real —
      // otherwise these dreams stay weaker candidates for matching forever.
      const vec = await embedText(dreamEmbeddingText({ ...d, symbols, themes, emotions, mood }));
      if (vec) {
        await pool.query('UPDATE dreams SET embedding = $1::vector WHERE id = $2', [toVectorLiteral(vec), d.id]);
      } else {
        console.log('         (embedding not refreshed — embedText returned null)');
      }
    }
    repaired++;
  }

  console.log(`\n${APPLY ? 'repaired' : 'would repair'}: ${repaired}   skipped: ${failed}`);
  if (!APPLY) console.log('Nothing was written. Re-run with --apply to commit.');
  await pool.end();
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
