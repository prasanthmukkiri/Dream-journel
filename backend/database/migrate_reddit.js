// Reddit-style feed: votes + threaded comments + score on dreams(as posts).
// Additive, plus a one-time likes→votes backfill (likes are being replaced by votes).
// RUN IT:  cd backend/database && node migrate_reddit.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const migration = `
ALTER TABLE dreams   ADD COLUMN IF NOT EXISTS score INTEGER NOT NULL DEFAULT 0;
ALTER TABLE dreams   ADD COLUMN IF NOT EXISTS comment_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE comments ADD COLUMN IF NOT EXISTS parent_comment_id UUID REFERENCES comments(id) ON DELETE CASCADE;
ALTER TABLE comments ADD COLUMN IF NOT EXISTS score INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_id UUID NOT NULL,
  target_type VARCHAR(8) NOT NULL CHECK (target_type IN ('post','comment')),
  value SMALLINT NOT NULL CHECK (value IN (-1, 1)),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE (user_id, target_id)
);
CREATE INDEX IF NOT EXISTS idx_votes_target ON votes(target_id, target_type);
CREATE INDEX IF NOT EXISTS idx_comments_parent ON comments(parent_comment_id);
CREATE INDEX IF NOT EXISTS idx_dreams_score ON dreams(score DESC, created_at DESC) WHERE is_public = true;
`;

(async () => {
  console.log('Running Reddit-feed migration…');
  try {
    await pool.query(migration);

    // Backfill: seed each public dream's score from its like_count.
    await pool.query('UPDATE dreams SET score = COALESCE(like_count, 0) WHERE score = 0');

    // Import existing likes as upvotes (idempotent).
    await pool.query(`
      INSERT INTO votes (user_id, target_id, target_type, value)
      SELECT user_id, dream_id, 'post', 1 FROM likes
      ON CONFLICT (user_id, target_id) DO NOTHING
    `);

    // Backfill comment counts.
    await pool.query(`
      UPDATE dreams d SET comment_count = sub.n
      FROM (SELECT dream_id, COUNT(*) AS n FROM comments GROUP BY dream_id) sub
      WHERE sub.dream_id = d.id
    `);

    console.log('✓ Reddit-feed migration completed.');
  } catch (err) {
    console.error('✗ Migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
