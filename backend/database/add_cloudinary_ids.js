require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 10000,
});

async function migrate() {
  await pool.query(`
    ALTER TABLE dreams
      ADD COLUMN IF NOT EXISTS cloudinary_ids JSONB DEFAULT '[]',
      ADD COLUMN IF NOT EXISTS audio_public_id TEXT,
      ADD COLUMN IF NOT EXISTS video_public_id TEXT;
  `);
  console.log('Migration done: cloudinary_ids, audio_public_id, video_public_id added');
  await pool.end();
}

migrate().catch(err => { console.error(err); process.exit(1); });
