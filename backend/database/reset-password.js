require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcrypt');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 30000,
});

async function main() {
  const email = 'prasanthnaidu0987@gmail.com';
  const newPassword = 'Echo@1234';

  const hash = await bcrypt.hash(newPassword, 12);
  const { rows } = await pool.query(
    'UPDATE users SET password_hash = $1 WHERE email = $2 RETURNING id, email, username',
    [hash, email]
  );

  if (rows.length === 0) {
    console.log('No user found with email:', email);
  } else {
    console.log('Password reset successful!');
    console.log('User:', rows[0]);
    console.log('\nNew credentials:');
    console.log('  Email:   ', email);
    console.log('  Password:', newPassword);
  }

  await pool.end();
}

main().catch(console.error);
