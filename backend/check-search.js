require('dotenv').config();
const { Pool } = require('pg');
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 30000,
});

async function main() {
  const q = 'aryan';
  console.log(`Searching for users matching: "${q}"`);
  const { rows } = await pool.query(
    `SELECT id, username, full_name, dream_streak FROM users WHERE username ILIKE $1 OR full_name ILIKE $1 LIMIT 10`,
    [`%${q}%`]
  );
  console.log(`Found ${rows.length} users:`);
  rows.forEach(r => console.log(' -', r.username, '/', r.full_name));

  const total = await pool.query('SELECT COUNT(*) FROM users');
  console.log(`\nTotal users in DB: ${total.rows[0].count}`);
  await pool.end();
}

main().catch(e => { console.error('Error:', e.message); process.exit(1); });
