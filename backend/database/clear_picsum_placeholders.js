// Clear placeholder images that were never dream art.
//
// Five dreams point image_url at picsum.photos, a random-stock-photo service.
// Two problems with that in a live app:
//
//   1. The picture has nothing to do with the dream. One of them comes back as
//      a solid bright yellow rectangle, which is what you actually see in the
//      feed and on the profile grid — jarring against a dark theme and easy to
//      mistake for a broken image.
//   2. It puts a third party in the render path of live content. If picsum is
//      slow, rate-limits, or disappears, those cards break.
//
// Four belong to seeded accounts; one ("Falling Through Clouds") is a real
// public dream on prasanth_mukkiri, and it is currently half of a live match
// pair. Clearing the URL is safe for all of them: the cards already render
// text-only dreams, and the match itself is unaffected.
//
// Not reversible from here, but not lossy either — nothing original is being
// destroyed, only a link to a random photograph.
//
//   RUN:  node database/clear_picsum_placeholders.js            (preview)
//         node database/clear_picsum_placeholders.js --commit   (writes)
require('dotenv').config();
const pool = require('../src/config/database');

const COMMIT = process.argv.includes('--commit');

(async () => {
  try {
    const { rows } = await pool.query(
      `SELECT d.id, d.title, u.username, d.is_public
         FROM dreams d JOIN users u ON u.id = d.user_id
        WHERE d.image_url LIKE '%picsum.photos%'
        ORDER BY u.is_seed, d.created_at`
    );

    if (!rows.length) {
      console.log('Nothing to do — no picsum placeholders left.');
      return;
    }

    console.log(`${rows.length} dream(s) using a picsum placeholder:\n`);
    for (const r of rows) {
      console.log(`  ${r.is_public ? 'public ' : 'private'}  ${r.username.padEnd(20)} "${r.title}"`);
    }

    if (!COMMIT) {
      console.log('\nPREVIEW — nothing written. Re-run with --commit to clear them.');
      return;
    }

    const res = await pool.query(
      `UPDATE dreams SET image_url = NULL, image_urls = NULL, cloudinary_ids = NULL
        WHERE image_url LIKE '%picsum.photos%'`
    );
    const left = (await pool.query(
      `SELECT COUNT(*)::int n FROM dreams WHERE image_url LIKE '%picsum.photos%'`)).rows[0].n;
    console.log(`\n✓ cleared ${res.rowCount}; remaining picsum references: ${left} (must be 0)`);
  } catch (err) {
    console.error('✗ failed:', err.message);
    process.exit(1);
  } finally { await pool.end(); }
})();
