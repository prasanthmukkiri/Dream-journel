// Quick health sweep: DB wiring, key tables, and which integrations are configured.
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
const API = 'http://localhost:5000';

(async () => {
  // 1. backend reachable
  let health = 'DOWN';
  try { const r = await fetch(API + '/health'); health = (await r.json()).status; } catch {}
  console.log('Backend /health     :', health);

  // 2. DB connectivity + core table counts
  const q = async (sql) => { try { return (await pool.query(sql)).rows[0].n; } catch (e) { return 'ERR:' + e.message.slice(0, 40); } };
  console.log('\nDatabase (Neon):');
  console.log('  users             :', await q('SELECT COUNT(*) n FROM users'));
  console.log('  dreams (posts)    :', await q('SELECT COUNT(*) n FROM dreams'));
  console.log('  comments          :', await q('SELECT COUNT(*) n FROM comments'));
  console.log('  wallets           :', await q('SELECT COUNT(*) n FROM wallets'));
  console.log('  transactions      :', await q('SELECT COUNT(*) n FROM transactions'));
  console.log('  admins            :', await q('SELECT COUNT(*) n FROM admins'));
  console.log('  admins w/ 2FA on  :', await q('SELECT COUNT(*) n FROM admins WHERE totp_enabled'));
  console.log('  push_campaigns    :', await q('SELECT COUNT(*) n FROM push_campaigns'));

  // 3. wallet/user parity (every user should have a wallet via the trigger)
  const orphans = await q('SELECT COUNT(*) n FROM users u LEFT JOIN wallets w ON w.user_id=u.id WHERE w.user_id IS NULL');
  console.log('  users w/o wallet  :', orphans, orphans === '0' || orphans === 0 ? '✓' : '✗ (trigger gap)');

  // 4. integrations configured?
  const has = (k) => process.env[k] ? '✓' : '— missing';
  console.log('\nIntegrations (env):');
  console.log('  Postgres URL      :', has('DATABASE_URL'));
  console.log('  Redis (Upstash)   :', has('UPSTASH_REDIS_REST_URL'));
  console.log('  Groq (AI text)    :', has('GROQ_API_KEY'));
  console.log('  Stability (image) :', has('STABILITY_API_KEY'));
  console.log('  Gemini (embed)    :', has('GEMINI_API_KEY'));
  console.log('  Cloudinary        :', has('CLOUDINARY_API_KEY'));
  console.log('  Resend (email)    :', has('RESEND_API_KEY'));
  console.log('  Firebase B64      :', process.env.FIREBASE_SERVICE_ACCOUNT_B64 ? '✓' : '— (using local json file)');
  console.log('  Sentry DSN        :', has('SENTRY_DSN'));
  console.log('  JWT secrets       :', (process.env.JWT_ACCESS_SECRET && process.env.JWT_REFRESH_SECRET) ? '✓' : '— missing');
  console.log('\n  NODE_ENV          :', process.env.NODE_ENV || '(unset → development)');
  console.log('  COINS_DEV_PURCHASES:', process.env.COINS_DEV_PURCHASES === 'true' ? 'ON (dev only — must be OFF in prod)' : 'off');

  await pool.end();
})();
