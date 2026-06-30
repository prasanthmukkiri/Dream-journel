// End-to-end test of admin 2FA. Creates a throwaway admin, drives the HTTP
// endpoints exactly as the app would, then deletes it. No real account touched.
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const bcrypt = require('bcrypt');
const { authenticator } = require('otplib');

const API = 'http://localhost:5000';
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
const EMAIL = `_2fa_test_${Date.now()}@echo.local`;
const PASS = 'Test12345!';

const j = async (path, opts = {}) => {
  const r = await fetch(API + path, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json', ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let data = null; try { data = await r.json(); } catch {}
  return { status: r.status, data };
};

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗', name); } };

(async () => {
  // seed a temp superadmin
  const hash = await bcrypt.hash(PASS, 12);
  const ins = await pool.query(
    `INSERT INTO admins (username, email, password_hash, role, is_active)
     VALUES ($1,$2,$3,'superadmin',true) RETURNING id`,
    [`_2fa_${Date.now()}`, EMAIL, hash]
  );
  const adminId = ins.rows[0].id;
  console.log('Temp admin', adminId, EMAIL);

  try {
    // 1. login (no 2FA yet) → token
    let r = await j('/api/auth/login', { method: 'POST', body: { email: EMAIL, password: PASS } });
    ok('login without 2FA returns token', r.status === 200 && r.data.isAdmin && r.data.accessToken);
    const token = r.data.accessToken;

    // 2. /me shows totp disabled
    r = await j('/api/admin/me', { token });
    ok('/me totp_enabled=false initially', r.data.admin.totp_enabled === false);

    // 3. setup → qr + secret
    r = await j('/api/admin/2fa/setup', { method: 'POST', token });
    ok('setup returns QR data-url', r.status === 200 && /^data:image\/png;base64,/.test(r.data.qr || ''));
    ok('setup returns secret', !!r.data.secret);
    const secret = r.data.secret;

    // 4. enable with WRONG code → rejected
    r = await j('/api/admin/2fa/enable', { method: 'POST', token, body: { code: '000000' } });
    ok('enable rejects wrong code', r.status === 400);

    // 5. enable with correct code
    let code = authenticator.generate(secret);
    r = await j('/api/admin/2fa/enable', { method: 'POST', token, body: { code } });
    ok('enable accepts correct code', r.status === 200 && r.data.enabled === true);

    // 6. /me now shows enabled
    r = await j('/api/admin/me', { token });
    ok('/me totp_enabled=true after enable', r.data.admin.totp_enabled === true);

    // 7. login WITHOUT code → twoFactorRequired, no token
    r = await j('/api/auth/login', { method: 'POST', body: { email: EMAIL, password: PASS } });
    ok('login now demands 2FA (no token)', r.status === 200 && r.data.twoFactorRequired === true && !r.data.accessToken);

    // 8. login with WRONG code → 401
    r = await j('/api/auth/login', { method: 'POST', body: { email: EMAIL, password: PASS, totpCode: '000000' } });
    ok('login rejects wrong 2FA code', r.status === 401);

    // 9. login with correct code → token
    code = authenticator.generate(secret);
    r = await j('/api/auth/login', { method: 'POST', body: { email: EMAIL, password: PASS, totpCode: code } });
    ok('login with correct code returns token', r.status === 200 && !!r.data.accessToken);

    // 10. disable with wrong code → rejected, still on
    r = await j('/api/admin/2fa/disable', { method: 'POST', token, body: { code: '000000' } });
    ok('disable rejects wrong code', r.status === 400);

    // 11. disable with correct code
    code = authenticator.generate(secret);
    r = await j('/api/admin/2fa/disable', { method: 'POST', token, body: { code } });
    ok('disable accepts correct code', r.status === 200 && r.data.enabled === false);

    // 12. login without code works again
    r = await j('/api/auth/login', { method: 'POST', body: { email: EMAIL, password: PASS } });
    ok('login without code works after disable', r.status === 200 && !!r.data.accessToken);

    // 13. secret wiped on disable
    const chk = await pool.query('SELECT totp_secret, totp_enabled FROM admins WHERE id=$1', [adminId]);
    ok('secret cleared + disabled in DB', chk.rows[0].totp_secret === null && chk.rows[0].totp_enabled === false);
  } finally {
    await pool.query('DELETE FROM admins WHERE id=$1', [adminId]);
    await pool.end();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
})();
