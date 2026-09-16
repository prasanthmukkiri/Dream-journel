const express = require('express');
const router = express.Router();
const { banMessage, banHasElapsed } = require('../utils/banCheck');
const { body, validationResult } = require('express-validator');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const newJti = () => crypto.randomBytes(16).toString('hex'); // unique id per refresh token
const { OAuth2Client } = require('google-auth-library');
const googleClient = new OAuth2Client(process.env.GOOGLE_WEB_CLIENT_ID);

const { v4: uuidv4 } = require('uuid');
const { MIN_AGE, isAdult } = require('../utils/age');
const DEV_MODE = process.env.NODE_ENV === 'development';
const isDevDB = !process.env.DATABASE_URL || process.env.DATABASE_URL.includes('[password]') || process.env.DATABASE_URL.includes('[project]');
const pool = isDevDB ? require('../config/devDatabase') : require('../config/database');
const redis = DEV_MODE ? require('../config/devRedis') : require('../config/redis');
const { generateOTP, storeOTP, verifyOTP, sendOTPViaSMS, markEmailVerified, consumeEmailVerified, isEmailVerified } = require('../services/otpService');
const { sendOTPEmail } = require('../services/emailService');
const { canonicalUsername, isReservedUsername, validateUsername } = require('../utils/username');
const { authLimiter } = require('../middleware/rateLimiter');
const { grantSignupBonus } = require('../services/coinService');
const logger = require('../config/logger');
const refreshStore = require('../utils/refreshStore');

// Refresh-token cookie options. Lives in utils/cookieOpts.js so a test can pin
// sameSite: 'strict', which the production CORS allowlist depends on — see the
// note there before changing it.
const { refreshCookieOpts } = require('../utils/cookieOpts');

const validatePhone = body('phone')
  .trim()
  .matches(/^\+91[6-9]\d{9}$/)
  .withMessage('Valid Indian phone number required (+91XXXXXXXXXX)');

// Applied at EVERY path that mints a token. See utils/banCheck.js for why the
// check lives here and not in authenticateToken. Returns true when it has
// already answered the request, so callers just `if (await blockIfBanned(...)) return;`.
async function blockIfBanned(res, user) {
  const msg = banMessage(user);
  if (msg) {
    res.status(403).json({ error: msg });
    return true;
  }
  if (banHasElapsed(user)) {
    await pool.query(
      "UPDATE users SET account_status='active', banned_until=NULL, ban_reason=NULL WHERE id=$1",
      [user.id]
    ).catch(() => {});
    user.account_status = 'active';
  }
  return false;
}

router.post('/send-otp', authLimiter, validatePhone, async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: errors.array()[0].msg });
  }

  try {
    const { phone } = req.body;
    const otp = generateOTP();
    await storeOTP(phone, otp);
    const result = await sendOTPViaSMS(phone, otp);

    const response = { message: 'OTP sent successfully' };
    if (process.env.NODE_ENV === 'development' && result.devOtp) {
      response.devOtp = result.devOtp;
    }
    res.json(response);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/verify-otp',
  authLimiter,
  [
    validatePhone,
    body('otp')
      .trim()
      .isLength({ min: 6, max: 6 })
      .isNumeric()
      .withMessage('Valid 6-digit OTP required'),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const { phone, otp } = req.body;
      const isValid = await verifyOTP(phone, otp);
      if (!isValid) {
        return res.status(401).json({ error: 'Invalid or expired OTP' });
      }

      let user = await pool.query('SELECT id, phone, username, avatar_url, dream_streak, account_status, banned_until, ban_reason FROM users WHERE phone = $1', [phone]);

      if (user.rows.length === 0) {
        const username = `dreamer_${Math.random().toString(36).slice(2, 8)}`;
        const result = await pool.query(
          'INSERT INTO users (id, phone, username, username_canonical) VALUES ($1, $2, $3, $4) RETURNING id, phone, username, avatar_url, dream_streak',
          [uuidv4(), phone, username, canonicalUsername(username)]
        );
        user = result;
        await grantSignupBonus(result.rows[0].id); // one-time welcome coins (new account only)
      }

      const userData = user.rows[0];
      if (await blockIfBanned(res, userData)) return;

      const accessToken = jwt.sign(
        { id: userData.id, phone: userData.phone },
        process.env.JWT_ACCESS_SECRET,
        { expiresIn: '1h' }
      );

      const refreshToken = await refreshStore.issueRefresh(redis, userData.id);
      res.cookie('refreshToken', refreshToken, refreshCookieOpts());

      res.json({
        accessToken,
        user: {
          id: userData.id,
          phone: userData.phone,
          username: userData.username,
          avatarUrl: userData.avatar_url,
          dreamStreak: userData.dream_streak,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/refresh', async (req, res, next) => {
  try {
    const token = req.cookies?.refreshToken;
    if (!token) return res.status(401).json({ error: 'No refresh token' });

    const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    const uid = decoded.id || decoded.userId; // unified claim (older tokens used userId)

    // Multi-device: this device's token must be active (jti live + epoch current).
    if (!(await refreshStore.isActive(redis, uid, decoded))) {
      return res.status(401).json({ error: 'Invalid refresh token' });
    }

    const user = await pool.query('SELECT id, phone, username, account_status, banned_until, ban_reason FROM users WHERE id = $1', [uid]);
    if (user.rows.length === 0) return res.status(401).json({ error: 'User not found' });
    // Without this a banned user keeps minting access tokens for the refresh
    // cookie's full 30 days, which made every ban advisory.
    if (await blockIfBanned(res, user.rows[0])) return;

    const accessToken = jwt.sign(
      { id: user.rows[0].id, username: user.rows[0].username, phone: user.rows[0].phone },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );

    // Rotate ONLY this device's token (other devices stay signed in).
    const newRefresh = await refreshStore.rotateRefresh(redis, uid, decoded.jti);
    res.cookie('refreshToken', newRefresh, refreshCookieOpts());

    res.json({ accessToken });
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Invalid refresh token' });
    }
    next(err);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    const token = req.cookies?.refreshToken;
    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
        await refreshStore.revokeOne(redis, decoded.id || decoded.userId, decoded.jti);
      } catch (_) {}
    }

    res.clearCookie('refreshToken', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
    });

    res.json({ message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
});

// ── Coin-checkout handoff (mobile → web) ──────────────────────────────────────
// The Android app can't sell coins in-app, so it hands the purchase off to
// Razorpay on the website. It mints a one-time token (POST /api/coins/checkout-
// handoff) and opens /pay?ho=<token> in the browser; this endpoint exchanges that
// token for a normal web session so the user lands on the coin store signed in.
// The token is single-use (burned on read) and expired 5 min after minting.
router.post('/handoff', authLimiter, async (req, res, next) => {
  try {
    const token = String(req.body.token || '').trim();
    if (!token || token.length > 128) return res.status(400).json({ error: 'Missing token' });
    const key = `coinhandoff:${token}`;
    const userId = await redis.get(key);
    if (!userId) return res.status(401).json({ error: 'This checkout link has expired. Please try again from the app.' });
    await redis.del(key).catch(() => {}); // one-time use — burn it immediately

    const uq = await pool.query('SELECT id, username, email, avatar_url, account_status, banned_until, ban_reason FROM users WHERE id = $1', [String(userId)]);
    const user = uq.rows[0];
    if (!user) return res.status(404).json({ error: 'Account not found' });
    if (await blockIfBanned(res, user)) return;

    const accessToken = jwt.sign({ id: user.id, username: user.username }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
    const refreshTok = await refreshStore.issueRefresh(redis, user.id);
    res.cookie('refreshToken', refreshTok, refreshCookieOpts());
    res.json({
      accessToken,
      user: { id: user.id, username: user.username, email: user.email, avatarUrl: user.avatar_url },
    });
  } catch (err) { next(err); }
});

// ── Check username availability ───────────────────────────────────────────────
router.get('/check-username/:username', async (req, res, next) => {
  try {
    const { username } = req.params;
    const fmtErr = validateUsername(username);
    if (fmtErr) {
      return res.json({ available: false, reason: fmtErr });
    }
    if (isReservedUsername(username)) {
      return res.json({ available: false, reason: 'This username is reserved' });
    }
    const canon = canonicalUsername(username);
    const { rows } = await pool.query(
      'SELECT id FROM users WHERE username = $1 OR username_canonical = $2',
      [username, canon]
    );
    if (rows.length > 0) {
      return res.json({ available: false, reason: 'That name (or a look-alike) is already taken' });
    }
    res.json({ available: true });
  } catch (err) { next(err); }
});

// ── Google OAuth ──────────────────────────────────────────────────────────────
router.post('/google', authLimiter,
  [
    body('idToken').notEmpty().withMessage('Google ID token required'),
    body('mode').optional().isIn(['login', 'register']),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const { idToken, mode = 'login' } = req.body;

      const ticket = await googleClient.verifyIdToken({
        idToken,
        audience: process.env.GOOGLE_WEB_CLIENT_ID,
      });
      const payload = ticket.getPayload();
      const { email, name, picture } = payload;

      if (!email) return res.status(400).json({ error: 'Google account has no email' });

      const existing = await pool.query('SELECT * FROM users WHERE email = $1', [email]);

      // LOGIN mode: account must already exist
      if (mode === 'login') {
        if (existing.rows.length === 0) {
          return res.status(404).json({ error: 'No Hallune account found for this Google email. Please register first.' });
        }
        const user = existing.rows[0];
        if (await blockIfBanned(res, user)) return;
        if (picture && user.avatar_url !== picture) {
          await pool.query('UPDATE users SET avatar_url=$1, updated_at=NOW() WHERE id=$2', [picture, user.id]);
          user.avatar_url = picture;
        }
        const accessToken = jwt.sign({ id: user.id, username: user.username }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
        const refreshTok  = await refreshStore.issueRefresh(redis, user.id);
        res.cookie('refreshToken', refreshTok, refreshCookieOpts());
        return res.json({ accessToken, user: { id: user.id, username: user.username, email: user.email, full_name: user.full_name, avatar_url: user.avatar_url, dob: user.dob, sex: user.sex, country: user.country } });
      }

      // REGISTER mode: create new account (email must not already exist)
      if (existing.rows.length > 0) {
        // Account exists — just log them in
        const user = existing.rows[0];
        if (await blockIfBanned(res, user)) return;
        const accessToken = jwt.sign({ id: user.id, username: user.username }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
        const refreshTok  = await refreshStore.issueRefresh(redis, user.id);
        res.cookie('refreshToken', refreshTok, refreshCookieOpts());
        return res.json({ accessToken, user: { id: user.id, username: user.username, email: user.email, full_name: user.full_name, avatar_url: user.avatar_url, dob: user.dob, sex: user.sex, country: user.country }, alreadyExists: true });
      }

      // Brand new Google user — create with temp username, will be set in CompleteProfile
      const base = (name || email.split('@')[0]).toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 20);
      let tempUsername = base;
      const taken = await pool.query(
        'SELECT id FROM users WHERE username=$1 OR username_canonical=$2',
        [tempUsername, canonicalUsername(tempUsername)]
      );
      if (taken.rows.length > 0) tempUsername = `${base}_${Date.now().toString().slice(-5)}`;

      const { rows } = await pool.query(
        `INSERT INTO users (id, email, full_name, username, username_canonical, avatar_url, email_verified)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, true) RETURNING *`,
        [email, name || tempUsername, tempUsername, canonicalUsername(tempUsername), picture || null]
      );
      const user = rows[0];
      await grantSignupBonus(user.id); // one-time welcome coins (new account only)
      const accessToken = jwt.sign({ id: user.id, username: user.username }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
      const refreshTok  = await refreshStore.issueRefresh(redis, user.id);
      res.cookie('refreshToken', refreshTok, refreshCookieOpts());
      res.json({ accessToken, user: { id: user.id, username: user.username, email: user.email, full_name: user.full_name, avatar_url: user.avatar_url, dob: null, sex: null, country: null } });
    } catch (err) {
      if (err.message?.includes('Token used too late') || err.message?.includes('Invalid token')) {
        return res.status(401).json({ error: 'Google token invalid or expired' });
      }
      next(err);
    }
  }
);

// ── Email OTP ─────────────────────────────────────────────────────────────────
router.post('/send-email-otp', authLimiter,
  body('email').isEmail().normalizeEmail(),
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const { email } = req.body;
      // Block re-registration: if this email already has an account, don't send a
      // signup OTP — tell them to log in instead (real-app behavior).
      const existing = await pool.query('SELECT 1 FROM users WHERE email = $1', [email]);
      if (existing.rows.length) {
        return res.status(409).json({ error: 'This email is already registered. Please log in instead.' });
      }
      const otp = generateOTP();
      await storeOTP(`email:${email}`, otp);
      const delivery = await sendOTPEmail(email, otp, 'verify');
      if (!DEV_MODE && !delivery.sent) {
        return res.status(503).json({ error: 'Could not send verification email. Please try again later.' });
      }
      const response = { message: 'OTP sent to email' };
      if (DEV_MODE) response.devOtp = otp;
      res.json(response);
    } catch (err) { next(err); }
  }
);

router.post('/verify-email-otp', authLimiter,
  [body('email').isEmail().normalizeEmail(), body('otp').isLength({ min: 6, max: 6 }).isNumeric()],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const { email, otp } = req.body;
      const valid = await verifyOTP(`email:${email}`, otp);
      if (!valid) return res.status(400).json({ error: 'Invalid or expired OTP' });
      await markEmailVerified(email);
      res.json({ message: 'Email verified' });
    } catch (err) { next(err); }
  }
);

// ── Register ──────────────────────────────────────────────────────────────────
router.post('/register', authLimiter, [
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  body('fullName').trim().isLength({ min: 2 }).escape(),
  body('username').trim().custom((v) => {
    const err = validateUsername(v);
    if (err) throw new Error(err);
    return true;
  }),
  // Age gate — DPDP Act: under-18s are children needing verifiable parental
  // consent (which we don't collect), so accounts are 18+.
  body('dob').custom((v) => {
    if (!v) throw new Error('Date of birth is required');
    if (!isAdult(v)) throw new Error(`You must be at least ${MIN_AGE} years old to use Hallune`);
    return true;
  }),
], async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
  try {
    const { email, password, fullName, username, phone, dob, country, sex } = req.body;

    // Require a verified email (set by /verify-email-otp). Prevents fake-email
    // signups. NOTE: we only PEEK here — the flag is consumed after the account
    // is actually created (below), so a failed create (e.g. username taken) never
    // burns the verification and the user can just fix it and tap again.
    const emailVerified = await isEmailVerified(email);
    if (!emailVerified) return res.status(403).json({ error: 'Please verify your email before creating an account' });

    // Reserved / famous names are off-limits
    if (isReservedUsername(username)) {
      return res.status(403).json({ error: 'This username is reserved and cannot be used' });
    }

    // Check duplicates (exact + look-alike canonical form)
    const canon = canonicalUsername(username);
    const existing = await pool.query(
      'SELECT id, email FROM users WHERE email=$1 OR username=$2 OR username_canonical=$3',
      [email, username, canon]
    );
    if (existing.rows.length > 0) {
      const emailTaken = existing.rows.some((r) => r.email === email);
      return res.status(409).json({ error: emailTaken ? 'Email already taken' : 'That username (or a look-alike) is already taken' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const userId = uuidv4();

    const { rows } = await pool.query(
      `INSERT INTO users (id, email, password_hash, full_name, username, username_canonical, phone, dob, country, sex, email_verified)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true) RETURNING *`,
      [userId, email, passwordHash, fullName, username, canon, phone || null, dob || null, country || null, sex || null]
    );
    const user = rows[0];
    // Account created — now burn the email-verification flag (best-effort cleanup).
    await consumeEmailVerified(email).catch(() => {});
    await grantSignupBonus(user.id); // one-time welcome coins (new account only)
    const accessToken = jwt.sign({ id: user.id, username: user.username }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
    const refreshTok  = await refreshStore.issueRefresh(redis, user.id);
    res.cookie('refreshToken', refreshTok, refreshCookieOpts());
    res.status(201).json({ accessToken, user: { id: user.id, username: user.username, email: user.email, full_name: user.full_name, avatar_url: user.avatar_url, dob: user.dob, sex: user.sex, country: user.country } });
  } catch (err) { next(err); }
});

// ── Email + Password Login ────────────────────────────────────────────────────
router.post('/login', authLimiter,
  [body('email').isEmail().normalizeEmail(), body('password').notEmpty()],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const { email, password } = req.body;

      // Admins sign in on this same screen — check the admins table first.
      try {
        const adminRes = await pool.query('SELECT * FROM admins WHERE email=$1 AND is_active=true', [email]);
        if (adminRes.rows.length > 0) {
          const admin = adminRes.rows[0];
          const ok = await bcrypt.compare(password, admin.password_hash);
          if (!ok) return res.status(401).json({ error: 'Invalid email or password' });
          // Super-admin: email-OTP second factor (always on). A 6-digit code is
          // emailed on the first call; the client re-submits it as `adminOtp`.
          if (admin.role === 'superadmin') {
            const adminOtp = String(req.body.adminOtp || '').replace(/\s/g, '');
            if (!adminOtp) {
              const otp = generateOTP();
              await storeOTP(`adminlogin:${admin.email}`, otp);
              const delivery = await sendOTPEmail(admin.email, otp, 'verify');
              if (!DEV_MODE && !delivery.sent) return res.status(503).json({ error: 'Could not send the login code. Please try again.' });
              const resp = { adminOtpRequired: true, email: admin.email };
              if (DEV_MODE) resp.devOtp = otp;
              return res.status(200).json(resp);
            }
            const valid = await verifyOTP(`adminlogin:${admin.email}`, adminOtp);
            if (!valid) return res.status(401).json({ error: 'Invalid or expired login code' });
          } else if (admin.totp_enabled) {
            // Staff second factor (TOTP) — required once the admin has enabled it.
            const totpCode = String(req.body.totpCode || '').replace(/\s/g, '');
            if (!totpCode) return res.status(200).json({ twoFactorRequired: true });
            const { authenticator } = require('otplib');
            if (!authenticator.verify({ token: totpCode, secret: admin.totp_secret })) {
              return res.status(401).json({ error: 'Invalid authentication code' });
            }
          }
          await pool.query('UPDATE admins SET last_login_at = NOW() WHERE id = $1', [admin.id]).catch(() => {});
          const adminToken = jwt.sign({ adminId: admin.id, role: admin.role, isAdmin: true }, process.env.JWT_ACCESS_SECRET, { expiresIn: '8h' });
          return res.json({
            accessToken: adminToken,
            isAdmin: true,
            admin: { id: admin.id, username: admin.username, email: admin.email, role: admin.role, full_name: admin.full_name },
          });
        }
      } catch (_) { /* admins table may not exist yet — fall through to user login */ }

      const { rows } = await pool.query('SELECT * FROM users WHERE email=$1', [email]);
      if (rows.length === 0) return res.status(401).json({ error: 'Invalid email or password' });
      const user = rows[0];
      if (!user.password_hash) return res.status(401).json({ error: 'Use phone OTP to login' });
      const match = await bcrypt.compare(password, user.password_hash);
      if (!match) return res.status(401).json({ error: 'Invalid email or password' });

      if (await blockIfBanned(res, user)) return;

      const accessToken = jwt.sign({ id: user.id, username: user.username }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
      const refreshTok  = await refreshStore.issueRefresh(redis, user.id);
      res.cookie('refreshToken', refreshTok, refreshCookieOpts());
      res.json({ accessToken, user: { id: user.id, username: user.username, email: user.email, full_name: user.full_name, avatar_url: user.avatar_url, dob: user.dob, sex: user.sex, country: user.country } });
    } catch (err) { next(err); }
  }
);

// ── Forgot password — request a reset code by email ───────────────────────────
router.post('/forgot-password', authLimiter,
  body('email').isEmail().normalizeEmail(),
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const { email } = req.body;
      // Only send a reset code to a registered email, with explicit feedback if
      // it's unknown. Note this allows a Google-only account (no password yet) to
      // set one via the reset flow — so "forgot password" works for them too.
      const u = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
      if (u.rows.length === 0) {
        return res.status(404).json({ error: "This email isn't registered. Check the address, or create an account." });
      }
      const otp = generateOTP();
      await storeOTP(`reset:${email}`, otp);
      const delivery = await sendOTPEmail(email, otp, 'reset');
      if (!DEV_MODE && !delivery.sent) return res.status(503).json({ error: 'Could not send the reset code. Please try again later.' });
      const resp = { message: 'A reset code has been sent to your email.' };
      if (DEV_MODE) resp.devOtp = otp;
      res.json(resp);
    } catch (err) { next(err); }
  }
);

// ── Reset password with the emailed code ──────────────────────────────────────
router.post('/reset-password', authLimiter,
  [
    body('email').isEmail().normalizeEmail(),
    body('otp').trim().isLength({ min: 6, max: 6 }).isNumeric(),
    body('newPassword').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const { email, otp, newPassword } = req.body;
      const valid = await verifyOTP(`reset:${email}`, otp);
      if (!valid) return res.status(400).json({ error: 'Invalid or expired code' });
      const u = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
      if (u.rows.length === 0) return res.status(400).json({ error: 'Invalid or expired code' });
      const hash = await bcrypt.hash(newPassword, 12);
      await pool.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [hash, u.rows[0].id]);
      await refreshStore.revokeAll(redis, u.rows[0].id).catch(() => {}); // sign out all devices
      res.json({ message: 'Password reset. Please log in.' });
    } catch (err) { next(err); }
  }
);

module.exports = router;
