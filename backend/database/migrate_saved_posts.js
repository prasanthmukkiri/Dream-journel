// Saved / bookmarked posts. Additive only.
//   RUN IT:  cd backend/database && node migrate_saved_posts.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const migration = `
CREATE TABLE IF NOT EXISTS saved_posts (
  user_id  UUID NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  dream_id UUID NOT NULL REFERENCES dreams(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (user_id, dream_id)
);
CREATE INDEX IF NOT EXISTS idx_saved_posts_user ON saved_posts(user_id, created_at DESC);
`;

(async () => {
  console.log('Running saved-posts migration…');
  try {
    await pool.query(migration);
    console.log('✓ saved-posts migration completed.');
  } catch (err) {
    console.error('✗ saved-posts migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
