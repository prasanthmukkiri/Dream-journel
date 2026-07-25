// ─────────────────────────────────────────────────────────────────────────────
//  Hallune — database setup runner
//
//  Provisions a database from empty to fully migrated with ONE command. Replaces
//  running ~38 migration scripts by hand, in the right order, without missing one.
//
//    npm run db:setup            (from backend/ — recommended)
//    node database/migrate-all.js
//    node database/migrate-all.js --plan     (print the ordered plan, run nothing)
//
//  How it works
//  ────────────
//  • Discovers every schema migration in this folder (migrate* / add_* / setup_* /
//    create_notifs) and skips seeds, backfills, and dev/util scripts.
//  • Runs each as its own process (they self-execute and manage their own pool),
//    injecting DATABASE_URL so it works regardless of cwd.
//  • MULTI-PASS + IDEMPOTENT: every migration is additive (CREATE … IF NOT EXISTS,
//    ADD COLUMN IF NOT EXISTS — "no drops"), so it is safe to re-run. If a
//    migration fails because a dependency hasn't run yet, it's deferred and retried
//    on the next pass. This converges without us hand-maintaining exact order.
//  • Exits non-zero (and prints the offending errors) only if a pass makes no
//    progress — i.e. something is genuinely broken, not just out of order.
// ─────────────────────────────────────────────────────────────────────────────
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const PLAN_ONLY = process.argv.includes('--plan') || process.argv.includes('--dry-run');
const SELF = path.basename(__filename);

// Only schema migrations. Excludes seed*/backfill_*/check-*/view/etc. by omission.
const INCLUDE = /^(migrate.*|add_.*|setup_.*|create_notifs)\.js$/;

// Base schema first → feature migrations → views/triggers last (they depend on
// tables existing). Within a tier, alphabetical; multi-pass handles the rest.
const tier = (f) => {
  if (f === 'migrate.js') return 0;         // core tables (users, dreams, …)
  if (f === 'create_notifs.js') return 1;   // follows + notifications
  if (f.startsWith('setup_')) return 3;     // views + consistency triggers
  return 2;                                 // add_* + migrate_* feature migrations
};

const files = fs.readdirSync(__dirname)
  .filter((f) => INCLUDE.test(f) && f !== SELF)
  // Code-point sort (not localeCompare) so '.' < '_': e.g. migrate_coins.js sorts
  // before migrate_coins_hardening.js, keeping a base ahead of what extends it.
  .sort((a, b) => tier(a) - tier(b) || (a < b ? -1 : a > b ? 1 : 0));

const maskDb = (url) => { try { const u = new URL(url); return `${u.hostname}${u.pathname}`; } catch { return '(unparseable DATABASE_URL)'; } };

if (!process.env.DATABASE_URL) {
  console.error('FATAL: DATABASE_URL is not set (looked in backend/.env). Aborting.');
  process.exit(1);
}

console.log(`\n  Hallune database setup`);
console.log(`  target : ${maskDb(process.env.DATABASE_URL)}`);
console.log(`  files  : ${files.length} schema migrations\n`);

if (PLAN_ONLY) {
  files.forEach((f, i) => console.log(`   ${String(i + 1).padStart(2)}. ${f}`));
  console.log('\n  (--plan) nothing was executed.\n');
  process.exit(0);
}

const runOne = (file) => spawnSync(process.execPath, [file], {
  cwd: __dirname,              // so each file's `../.env` resolves to backend/.env
  env: process.env,           // DATABASE_URL inherited; child dotenv won't override it
  encoding: 'utf8',
  timeout: 120000,
});

let pending = files.slice();
let pass = 0;
const applied = [];

while (pending.length) {
  pass++;
  const failed = [];
  let progressed = false;

  for (const file of pending) {
    process.stdout.write(`  ${file} … `);
    const res = runOne(file);
    if (res.status === 0) {
      console.log('✓');
      applied.push(file); progressed = true;
    } else {
      console.log('deferred');
      failed.push({ file, err: (res.stderr || res.stdout || res.error?.message || '').trim() });
    }
  }

  if (!failed.length) break;

  if (!progressed) {
    console.error(`\n  ✗ ${failed.length} migration(s) could not be applied (pass ${pass} made no progress):\n`);
    for (const f of failed) {
      const tail = f.err.split('\n').filter(Boolean).slice(-4).join('\n        ');
      console.error(`    ✗ ${f.file}\n        ${tail || '(no error output)'}\n`);
    }
    console.error('  Fix the error(s) above and re-run — already-applied migrations are skipped safely.\n');
    process.exit(1);
  }

  pending = failed.map((f) => f.file);
  console.log(`\n  ↻ pass ${pass}: ${pending.length} deferred, retrying (resolving dependency order)…\n`);
}

console.log(`\n  ✅ Database ready — ${applied.length} migrations applied over ${pass} pass(es).\n`);
process.exit(0);
