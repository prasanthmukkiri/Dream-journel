// Daily free-AI quota. Disabled (0): new users get a coin signup bonus instead,
// so AI generation is coin-funded from the very first use — no free tier.
//   free_daily_image = N free AI-image generations per day (0 = always costs coins)
//   free_daily_video = N free AI-video generations per day (0 = always costs coins)
// Stored in coin_prices (server-controlled, admin-editable). Re-runnable (upsert).
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
(async () => {
  try {
    await pool.query(`
      INSERT INTO coin_prices (action, cost) VALUES ('free_daily_image', 0), ('free_daily_video', 0)
      ON CONFLICT (action) DO UPDATE SET cost = EXCLUDED.cost`);
    console.log('✓ free quota disabled: AI generation is coin-funded (signup bonus covers first use)');
    console.table((await pool.query("SELECT action, cost FROM coin_prices ORDER BY action")).rows);
  } catch (e) { console.error('✗', e.message); process.exit(1); }
  finally { await pool.end(); }
})();
