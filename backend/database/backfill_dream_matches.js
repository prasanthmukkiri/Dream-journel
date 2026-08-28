// One-time backfill: run dream matching across ALL existing public dreams
// (wide window, no notifications) so matches exist for dreams posted before the
// matcher was wired into post creation.
//   RUN IT:  cd backend/database && node backfill_dream_matches.js
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const pool = require('../src/config/database');
const { runDreamMatching } = require('../src/services/matchingService');

const WINDOW_DAYS = 3650; // ~10 years = effectively all-time

(async () => {
  console.log('Backfilling dream matches across all public dreams…');
  try {
    // Candidates are dreams the matcher can actually score. Matching is semantic
    // now, so an embedding is enough — the old "at least 2 symbols" filter was
    // written for the symbol-overlap matcher and silently skipped every embedded
    // dream whose AI analysis produced no symbols.
    const { rows } = await pool.query(
      "SELECT id, symbols FROM dreams WHERE is_public = true AND (embedding IS NOT NULL OR array_length(symbols,1) >= 2) ORDER BY created_at ASC"
    );
    console.log(`  ${rows.length} candidate dreams`);
    let total = 0;
    for (const d of rows) {
      const n = await runDreamMatching(d.id, d.symbols, WINDOW_DAYS, false); // notify=false
      total += n || 0;
    }
    const count = (await pool.query('SELECT COUNT(*)::int n FROM dream_matches')).rows[0].n;
    console.log(`✓ Backfill done. dream_matches now has ${count} rows (created ~${total} this run).`);
  } catch (err) {
    console.error('✗ Backfill failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
