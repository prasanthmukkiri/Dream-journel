// Mark the seeded demo accounts, so matching can leave them out.
//
// Hallune launched with a seeded catalogue so the feed and the Dream Map
// wouldn't look empty — 51 fictional accounts and ~102 dreams from
// seed_dreams.js. That's fine for a feed. It is NOT fine for matching: a match
// invites a DM, and a DM to an account nobody reads is a dead end. Measured on
// 2026-09-16, a third of all match pairs (44 of 136) paired a real user with a
// fictional one.
//
// Matching needs to filter these out, and the only signal available today is
// the email shape seed_dreams.js gives them:
//     email = REPLACE(username,'_','.') || '@gmail.com'
// That heuristic is fine to run ONCE, under review, with the list printed. It
// is NOT fine in a live query — a genuine user called mira_dusk who happens to
// use mira.dusk@gmail.com would be silently excluded from matching forever.
// So we resolve it to an explicit column here, once, and query the column.
//
// Additive, idempotent, and DRY-RUN by default: it prints what it would flag and
// changes nothing. Re-read the list, then re-run with --commit.
//
//   RUN:  node database/migrate_seed_flag.js            (dry run, safe)
//         node database/migrate_seed_flag.js --commit   (writes)
require('dotenv').config();
// The app's pool, not a hand-rolled one: it verifies Neon's certificate
// (rejectUnauthorized: true), which the older migrations in here do not.
const pool = require('../src/config/database');

const COMMIT = process.argv.includes('--commit');

// There are TWO seeding scripts, and they mint accounts differently.
//
//   seed_dreams.js  derives the email FROM the username:
//                   mira_dusk -> mira.dusk@gmail.com          (51 accounts)
//   seed-users.js   hardcodes a real-looking name instead:
//                   meera_visions -> meera.patel@gmail.com    (10 accounts)
//
// The shape test below only ever catches the first kind. Matching on shape
// alone silently left the seed-users.js ten unflagged, and they went straight
// on matching real people — which is exactly the thing this flag exists to
// stop. The second list is explicit because nothing about those rows is
// derivable; it is copied from seed-users.js and must be updated alongside it.
// A third source of non-people: automated QA runs, which mint accounts like
// qafix1785189614480@example.com. They are not seed CONTENT, but for every
// social purpose they are the same thing — nobody is behind them. Before this,
// 19 of 21 surviving match rows paired a real user with a QA account, so the
// Matches screen read "qafix1785189614480 — a soul who shared your dream".
// @example.com is reserved by RFC 2606 and can never be a real address, so it
// is a safe test.
//
// The flag therefore means "synthetic account, keep out of social features",
// not strictly "seeded demo content".
const SEED_SHAPE = `email = REPLACE(username,'_','.') || '@gmail.com'`;
const SEED_USERNAMES = [
  'aryan_dreams', 'priya_cosmos', 'rohan_sleepwalker', 'ananya_stardust', 'vikram_nightsky',
  'kavya_moonchild', 'aditya_dreamweaver', 'meera_visions', 'karan_sleepscapes', 'divya_dreamcatcher',
];
const SEED_TEST = `(${SEED_SHAPE} OR username = ANY($1::text[]) OR email LIKE '%@example.com')`;

(async () => {
  try {
    // The column is additive and harmless on its own, so it goes in either way —
    // a dry run still leaves the schema ready and every account defaulted to real.
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_seed BOOLEAN NOT NULL DEFAULT false`);
    console.log('✓ users.is_seed ready (default false)\n');

    // Only ever ADD flags here. An account already marked real stays real, so a
    // re-run can't undo a correction made by hand.
    const { rows } = await pool.query(
      `SELECT username, email, created_at::date AS joined,
              (SELECT COUNT(*) FROM dreams d WHERE d.user_id = u.id)::int AS dreams
         FROM users u WHERE ${SEED_TEST} AND is_seed = false ORDER BY username`, [SEED_USERNAMES]);

    if (!rows.length) {
      console.log('Nothing new to flag — every seeded account is already marked.');
      return;
    }

    console.log(`${rows.length} account(s) match the seed shape:\n`);
    for (const r of rows) {
      console.log(`  ${r.username.padEnd(22)} ${r.email.padEnd(34)} ${r.joined.toISOString().slice(0, 10)}  ${r.dreams} dreams`);
    }

    // Loud, because a false positive here silently removes a real person from
    // matching and nothing would ever surface it.
    console.log('\n⚠  Read that list. Any REAL person in it loses matching until you unset');
    console.log('   their flag:  UPDATE users SET is_seed = false WHERE username = \'…\';');

    if (!COMMIT) {
      console.log('\nDRY RUN — nothing written. Re-run with --commit to apply.');
      return;
    }

    const res = await pool.query(
      `UPDATE users SET is_seed = true WHERE ${SEED_TEST} AND is_seed = false`, [SEED_USERNAMES]);
    console.log(`\n✓ flagged ${res.rowCount} account(s) as seed`);

    const tally = (await pool.query(
      `SELECT COUNT(*) FILTER (WHERE is_seed)::int AS seed,
              COUNT(*) FILTER (WHERE NOT is_seed)::int AS real FROM users`)).rows[0];
    console.log(`  users now: ${tally.seed} seed / ${tally.real} real`);
  } catch (err) {
    console.error('✗ failed:', err.message);
    process.exit(1);
  } finally { await pool.end(); }
})();
