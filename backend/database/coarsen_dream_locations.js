// Coarsen every stored dream location to the ~1 km grid the app now writes.
//
// Dream Map pins are public and carry a username, and dreams are recorded at
// home at night, so a stored GPS fix is effectively a home address. New dreams
// have been coarsened at the point of writing since src/utils/coarseLocation.js
// landed; this brings the rows written before that in line, so no precise
// position survives anywhere - including in admin views and backups.
//
// IDEMPOTENT: rounding an already-rounded value returns the same value, so this
// is safe to run as many times as you like.
//
// IRREVERSIBLE: the precise coordinates are discarded. That is the entire point,
// but it does mean there is no undo. Take a Neon snapshot first if you want one.
//
//   node database/coarsen_dream_locations.js
require('dotenv').config();
const pool = require('../src/config/database');

const PLACES = 2; // must match src/utils/coarseLocation.js

(async () => {
  const before = await pool.query(
    `SELECT COUNT(*)::int AS located,
            COUNT(*) FILTER (WHERE ROUND(lat::numeric, $1) <> lat::numeric
                                OR ROUND(lng::numeric, $1) <> lng::numeric)::int AS precise
       FROM dreams WHERE lat IS NOT NULL`, [PLACES]);
  console.log(`dreams with a location   : ${before.rows[0].located}`);
  console.log(`stored at full precision : ${before.rows[0].precise}`);

  if (before.rows[0].precise === 0) {
    console.log('\nNothing to do — every location is already coarsened.');
    await pool.end();
    return;
  }

  const res = await pool.query(
    `UPDATE dreams
        SET lat = ROUND(lat::numeric, $1)::double precision,
            lng = ROUND(lng::numeric, $1)::double precision
      WHERE lat IS NOT NULL
        AND (ROUND(lat::numeric, $1) <> lat::numeric
          OR ROUND(lng::numeric, $1) <> lng::numeric)`, [PLACES]);
  console.log(`\ncoarsened                : ${res.rowCount} rows`);

  const after = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE ROUND(lat::numeric, $1) <> lat::numeric
                                OR ROUND(lng::numeric, $1) <> lng::numeric)::int AS precise
       FROM dreams WHERE lat IS NOT NULL`, [PLACES]);
  console.log(`still precise afterwards : ${after.rows[0].precise} (must be 0)`);

  await pool.end();
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
