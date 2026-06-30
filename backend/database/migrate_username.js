// Username integrity migration. Additive.
//   - username_canonical : look-alike skeleton, unique index (prevents
//     confusable duplicates like john / j0hn / John).
//   - username_changed_at : enforces the once-a-month rename limit.
// RUN IT:  cd backend/database && node migrate_username.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const { canonicalUsername } = require('../src/utils/username');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

(async () => {
  console.log('Running username integrity migration…');
  try {
    await pool.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS username_canonical TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS username_changed_at TIMESTAMP WITH TIME ZONE;
    `);

    // Backfill canonical + changed_at for existing rows.
    const { rows } = await pool.query('SELECT id, username, created_at FROM users');
    let updated = 0;
    for (const u of rows) {
      const canon = canonicalUsername(u.username);
      await pool.query(
        `UPDATE users
         SET username_canonical = $1,
             username_changed_at = COALESCE(username_changed_at, created_at, NOW())
         WHERE id = $2`,
        [canon, u.id]
      );
      updated++;
    }
    console.log(`✓ Backfilled ${updated} users.`);

    // Detect existing canonical collisions before adding the unique index.
    const dupes = await pool.query(`
      SELECT username_canonical, COUNT(*) AS n, array_agg(username) AS handles
      FROM users
      WHERE username_canonical IS NOT NULL AND username_canonical <> ''
      GROUP BY username_canonical
      HAVING COUNT(*) > 1
    `);

    if (dupes.rows.length > 0) {
      console.warn(`⚠ ${dupes.rows.length} canonical collision(s) already exist — creating a NON-unique index instead.`);
      console.warn('  Resolve these manually, then add the unique index:');
      dupes.rows.forEach((d) => console.warn(`    [${d.username_canonical}] → ${d.handles.join(', ')}`));
      await pool.query('CREATE INDEX IF NOT EXISTS idx_users_username_canonical ON users(username_canonical);');
    } else {
      await pool.query(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_canonical ON users(username_canonical) WHERE username_canonical IS NOT NULL AND username_canonical <> \'\';'
      );
      console.log('✓ Unique index on username_canonical created.');
    }

    console.log('✓ Username integrity migration completed.');
  } catch (err) {
    console.error('✗ Migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
