// Free daily AI quota so new users (0 coins) can still use the core feature.
//   free_daily_image = N free AI-image generations per day (image-only posts)
//   free_daily_video = N free AI-video generations per day (video is the paid upsell -> 0)
// Stored in coin_prices (server-controlled). Re-runnable (upsert).
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
(async () => {
  try {
    await pool.query(`
      INSERT INTO coin_prices (action, cost) VALUES ('free_daily_image', 3), ('free_daily_video', 0)
      ON CONFLICT (action) DO UPDATE SET cost = EXCLUDED.cost`);
    console.log('✓ free quota set: 3 free AI images/day, 0 free videos/day');
    console.table((await pool.query("SELECT action, cost FROM coin_prices ORDER BY action")).rows);
  } catch (e) { console.error('✗', e.message); process.exit(1); }
  finally { await pool.end(); }
})();
