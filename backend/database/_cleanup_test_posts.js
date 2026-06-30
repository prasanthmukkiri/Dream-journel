require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const p = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
(async () => {
  try {
    const r = await p.query(
      `DELETE FROM dreams WHERE user_id = (SELECT id FROM users WHERE email = 'webtest855472@echo.local') RETURNING id`
    );
    console.log('deleted test posts:', r.rowCount);
  } catch (e) { console.error('ERR', e.message); process.exit(1); }
  finally { await p.end(); }
})();
