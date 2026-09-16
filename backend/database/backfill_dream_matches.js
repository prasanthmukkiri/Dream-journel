// One-time backfill: run dream matching across ALL existing public dreams
// (wide window, no notifications) so matches exist for dreams posted before the
// matcher was wired into post creation.
//
// Safe to re-run: dream_matches has UNIQUE (dream_id_1, dream_id_2) and the
// insert is ON CONFLICT DO NOTHING, so a second pass adds only genuinely new
// pairs. notify=false means it never sends a notification or a push — matches
// simply appear on the Matches screen next time someone opens it.
//
// It writes to production, so it asks first.
//   RUN:  node database/backfill_dream_matches.js            (preview, safe)
//         node database/backfill_dream_matches.js --commit   (writes)
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const pool = require('../src/config/database');
const { runDreamMatching } = require('../src/services/matchingService');

const WINDOW_DAYS = 3650; // ~10 years = effectively all-time
const COMMIT = process.argv.includes('--commit');

(async () => {
  console.log('Backfilling dream matches across all public dreams…');
  try {
    // Candidates are dreams the matcher can actually score. Matching is semantic
    // now, so an embedding is enough — the old "at least 2 symbols" filter was
    // written for the symbol-overlap matcher and silently skipped every embedded
    // dream whose AI analysis produced no symbols.
    //
    // Seeded demo accounts are skipped outright. runDreamMatching refuses them
    // anyway, but there is no reason to walk 100+ dreams to be told no.
    const { rows } = await pool.query(
      `SELECT d.id, d.symbols FROM dreams d JOIN users u ON u.id = d.user_id
        WHERE d.is_public = true AND u.is_seed = false
          AND (d.embedding IS NOT NULL OR array_length(d.symbols,1) >= 2)
        ORDER BY d.created_at ASC`
    );
    const before = (await pool.query('SELECT COUNT(*)::int n FROM dream_matches')).rows[0].n;
    console.log(`  ${rows.length} candidate dreams (seeded accounts excluded)`);
    console.log(`  dream_matches currently holds ${before} rows`);

    if (!COMMIT) {
      console.log('\nPREVIEW — nothing written. Re-run with --commit to apply.');
      return;
    }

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
