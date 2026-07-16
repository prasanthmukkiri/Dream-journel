// DM message-requests: a stranger's first DM is a "request" the recipient must
// accept before it becomes a normal conversation. One row per user pair
// (canonical low/high ordering). Additive only.
//   RUN IT:  cd backend/database && node migrate_dm_requests.js
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const migration = `
CREATE TABLE IF NOT EXISTS dm_threads (
  user_lo      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_hi      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requester_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  accepted     BOOLEAN NOT NULL DEFAULT false,
  created_at   TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (user_lo, user_hi)
);
CREATE INDEX IF NOT EXISTS idx_dm_threads_users ON dm_threads(user_lo, user_hi);

-- Backfill: any existing conversation is treated as already accepted so current
-- chats aren't retroactively turned into pending requests.
INSERT INTO dm_threads (user_lo, user_hi, requester_id, accepted)
SELECT LEAST(sender_id, receiver_id), GREATEST(sender_id, receiver_id),
       (ARRAY_AGG(sender_id ORDER BY created_at ASC))[1], true
FROM messages
GROUP BY LEAST(sender_id, receiver_id), GREATEST(sender_id, receiver_id)
ON CONFLICT DO NOTHING;
`;

(async () => {
  console.log('Running DM message-requests migration…');
  try {
    await pool.query(migration);
    console.log('✓ DM message-requests migration completed.');
  } catch (err) {
    console.error('✗ migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
