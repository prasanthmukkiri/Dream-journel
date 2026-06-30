require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const p = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
(async () => {
  const d = await p.query(`SELECT platform_receipt_id, COUNT(*) c FROM transactions WHERE platform_receipt_id IS NOT NULL GROUP BY platform_receipt_id HAVING COUNT(*) > 1`);
  const t = await p.query('SELECT COUNT(*)::int n, COUNT(platform_receipt_id)::int withrcpt FROM transactions');
  console.log('duplicate receipt ids:', d.rowCount);
  console.log('total tx:', t.rows[0].n, 'with receipt id:', t.rows[0].withrcpt);
  await p.end();
})();
