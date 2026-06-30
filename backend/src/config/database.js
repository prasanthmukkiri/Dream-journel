const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Validate the server certificate (Neon's cert chains to a public CA).
  // Verified against the live DB; prevents MITM on the DB connection.
  ssl: { rejectUnauthorized: true },
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 30000,
});

pool.on('error', (err) => {
  require('./logger').error('PostgreSQL pool error', { error: err.message });
});

module.exports = pool;
