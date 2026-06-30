// Create a throwaway login account for website testing. Prints the credentials.
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const bcrypt = require('bcrypt');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

const stamp = Date.now().toString().slice(-6);
const EMAIL = `webtest${stamp}@echo.local`;
const USERNAME = `webtest${stamp}`;
const PASSWORD = 'Test12345!';

(async () => {
  try {
    const hash = await bcrypt.hash(PASSWORD, 12);
    // Insert minimally; rely on column defaults + the wallet trigger.
    const r = await pool.query(
      `INSERT INTO users (email, username, password_hash, full_name)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
       RETURNING id`,
      [EMAIL, USERNAME, hash, 'Web Tester']
    );
    console.log('USER_ID=' + r.rows[0].id);
    console.log('EMAIL=' + EMAIL);
    console.log('PASSWORD=' + PASSWORD);
  } catch (e) {
    console.error('ERR=' + e.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
