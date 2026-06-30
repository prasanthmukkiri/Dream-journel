// Map + mutual-connection migration. Additive only.
// RUN IT:  cd backend/database && node migrate_map.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const migration = `
-- Per-dream coordinates for the live world map
ALTER TABLE dreams ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION;
ALTER TABLE dreams ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION;
CREATE INDEX IF NOT EXISTS idx_dreams_map ON dreams(created_at DESC) WHERE is_public = true AND lat IS NOT NULL;

-- Mutual "dream connection" handshake (>=90% match → both must accept)
CREATE TABLE IF NOT EXISTS connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- canonical: user_a < user_b
  user_b UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dream_a UUID REFERENCES dreams(id) ON DELETE SET NULL,         -- user_a's dream
  dream_b UUID REFERENCES dreams(id) ON DELETE SET NULL,         -- user_b's dream
  score FLOAT NOT NULL,
  a_accepted BOOLEAN NOT NULL DEFAULT false,
  b_accepted BOOLEAN NOT NULL DEFAULT false,
  status VARCHAR(12) NOT NULL DEFAULT 'pending',                 -- pending | accepted | declined
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  responded_at TIMESTAMP WITH TIME ZONE,
  UNIQUE (user_a, user_b)
);
CREATE INDEX IF NOT EXISTS idx_connections_a ON connections(user_a, status);
CREATE INDEX IF NOT EXISTS idx_connections_b ON connections(user_b, status);
`;

(async () => {
  console.log('Running map + connections migration…');
  try {
    await pool.query(migration);
    console.log('✓ Map/connections migration completed.');
  } catch (err) {
    console.error('✗ Migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
