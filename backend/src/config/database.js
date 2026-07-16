// ── PostgreSQL pool ───────────────────────────────────────────────────────────
// Default: node-postgres over TCP 5432 (verified TLS).
//
// DB_OVER_WEBSOCKET=true → Neon's serverless driver, which tunnels the same
// Postgres protocol over WebSocket/443. Drop-in Pool replacement (queries,
// transactions, FOR UPDATE all work). Use when the local network blocks
// outbound 5432 (campus/office Wi-Fi) — port 443 is always open.
let pool;

if (process.env.DB_OVER_WEBSOCKET === 'true') {
  const { Pool, neonConfig } = require('@neondatabase/serverless');
  neonConfig.webSocketConstructor = globalThis.WebSocket || require('ws');
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 30000,
  });
  require('./logger').info('Database: Neon serverless driver (WebSocket/443)');
} else {
  const { Pool } = require('pg');
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    // Validate the server certificate (Neon's cert chains to a public CA).
    // Verified against the live DB; prevents MITM on the DB connection.
    ssl: { rejectUnauthorized: true },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 30000,
  });
}

pool.on('error', (err) => {
  require('./logger').error('PostgreSQL pool error', { error: err.message });
});

module.exports = pool;
