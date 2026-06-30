require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
pool.query("ALTER TABLE dreams ADD COLUMN IF NOT EXISTS image_urls JSONB DEFAULT '[]'")
  .then(() => { console.log('Added image_urls column'); pool.end(); })
  .catch(e => { console.error(e.message); pool.end(); process.exit(1); });
