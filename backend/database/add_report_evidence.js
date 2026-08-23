// A DM report needs to carry what was actually said, or a moderator sees a
// reporter, a reported user, and nothing to judge. `reason` is capped at 500
// characters by the route validators and is shown as a one-line label, so a
// conversation snapshot gets its own column rather than being crammed in there.
//
// ADDITIVE + IDEMPOTENT: safe to re-run.
//
//   node database/add_report_evidence.js
require('dotenv').config();
const pool = require('../src/config/database');

(async () => {
  await pool.query(`ALTER TABLE reports ADD COLUMN IF NOT EXISTS evidence TEXT`);

  const { rows } = await pool.query(
    `SELECT column_name FROM information_schema.columns
      WHERE table_name = 'reports' AND column_name = 'evidence'`
  );
  console.log(rows.length
    ? 'Migration done: reports.evidence present'
    : 'FAILED: reports.evidence missing after ALTER');

  await pool.end();
  if (!rows.length) process.exit(1);
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
