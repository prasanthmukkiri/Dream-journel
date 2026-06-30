// Create (or update) an admin account.
// USAGE:  node create_admin.js <username> <email> <password> [role]
//   role: superadmin | admin | support   (default: superadmin for the first one)
// Example: node create_admin.js root admin@echo.app StrongPass!23 superadmin
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const bcrypt = require('bcrypt');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

(async () => {
  const [username, email, password, role = 'superadmin'] = process.argv.slice(2);
  if (!username || !email || !password) {
    console.error('Usage: node create_admin.js <username> <email> <password> [role]');
    process.exit(1);
  }
  if (password.length < 8) { console.error('Password must be at least 8 characters.'); process.exit(1); }
  try {
    const hash = await bcrypt.hash(password, 12);
    const { rows } = await pool.query(
      `INSERT INTO admins (username, email, password_hash, full_name, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = EXCLUDED.role, is_active = true
       RETURNING id, username, email, role`,
      [username.toLowerCase(), email.toLowerCase(), hash, username, role]
    );
    console.log('✓ Admin ready:', JSON.stringify(rows[0]));
  } catch (err) {
    console.error('✗ Failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
