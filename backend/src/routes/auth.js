const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const newJti = () => crypto.randomBytes(16).toString('hex'); // unique id per refresh token
const { OAuth2Client } = require('google-auth-library');
const googleClient = new OAuth2Client(process.env.GOOGLE_WEB_CLIENT_ID);

const { v4: uuidv4 } = require('uuid');
const DEV_MODE = process.env.NODE_ENV === 'development';
const isDevDB = !process.env.DATABASE_URL || process.env.DATABASE_URL.includes('[password]') || process.env.DATABASE_URL.includes('[project]');
const pool = isDevDB ? require('../config/devDatabase') : require('../config/database');
const redis = DEV_MODE ? require('../config/devRedis') : require('../config/redis');
const { generateOTP, storeOTP, verifyOTP, sendOTPViaSMS, markEmailVerified, consumeEmailVerified } = require('../services/otpService');
const { sendOTPEmail } = require('../services/emailService');
const { canonicalUsername, isReservedUsername } = require('../utils/username');
const { authLimiter } = require('../middleware/rateLimiter');
const logger = require('../config/logger');

const validatePhone = body('phone')
  .trim()
  .matches(/^\+91[6-9]\d{9}$/)
  .withMessage('Valid Indian phone number required (+91XXXXXXXXXX)');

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

      let user = await pool.query('SELECT id, phone, username, avatar_url, dream_streak FROM users WHERE phone = $1', [phone]);

      if (user.rows.length === 0) {
        const username = `dreamer_${Math.random().toString(36).slice(2, 8)}`;
        const result = await pool.query(
          'INSERT INTO users (id, phone, username, username_canonical) VALUES ($1, $2, $3, $4) RETURNING id, phone, username, avatar_url, dream_streak',
          [uuidv4(), phone, username, canonicalUsername(username)]
        );
        user = result;
      }

      const userData = user.rows[0];

      const accessToken = jwt.sign(
        { id: userData.id, phone: userData.phone },
        process.env.JWT_ACCESS_SECRET,
        { expiresIn: '1h' }
      );

      const refreshToken = jwt.sign(
        { id: userData.id },
        process.env.JWT_REFRESH_SECRET,
        { expiresIn: '30d' }
      );

      await redis.set(`refresh:${userData.id}`, refreshToken, { ex: 30 * 24 * 60 * 60 });

      res.cookie('refreshToken', refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 30 * 24 * 60 * 60 * 1000,
      });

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
    const stored = await redis.get(`refresh:${uid}`);

    if (stored !== token) {
      return res.status(401).json({ error: 'Invalid refresh token' });
    }

    const user = await pool.query('SELECT id, phone, username FROM users WHERE id = $1', [uid]);
    if (user.rows.length === 0) return res.status(401).json({ error: 'User not found' });

    const accessToken = jwt.sign(
      { id: user.rows[0].id, username: user.rows[0].username, phone: user.rows[0].phone },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' }
    );

    // Rotate the refresh token: a used token is replaced + invalidated.
    // jti makes every issued refresh token unique (so the old one truly dies).
    const newRefresh = jwt.sign({ id: uid, jti: newJti() }, process.env.JWT_REFRESH_SECRET, { expiresIn: '30d' });
    await redis.set(`refresh:${uid}`, newRefresh, { ex: 30 * 24 * 60 * 60 });
    res.cookie('refreshToken', newRefresh, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });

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
        await redis.del(`refresh:${decoded.id || decoded.userId}`);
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

// ── Check username availability ───────────────────────────────────────────────
router.get('/check-username/:username', async (req, res, next) => {
  try {
    const { username } = req.params;
    if (!/^[a-z0-9_]{3,30}$/.test(username)) {
      return res.json({ available: false, reason: 'Lowercase letters, numbers, underscores only (3–30 chars)' });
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
          return res.status(404).json({ error: 'No ECHO account found for this Google email. Please register first.' });
        }
        const user = existing.rows[0];
        if (picture && user.avatar_url !== picture) {
          await pool.query('UPDATE users SET avatar_url=$1, updated_at=NOW() WHERE id=$2', [picture, user.id]);
          user.avatar_url = picture;
        }
        const accessToken = jwt.sign({ id: user.id, username: user.username }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
        const refreshTok  = jwt.sign({ id: user.id }, process.env.JWT_REFRESH_SECRET, { expiresIn: '30d' });
        await redis.set(`refresh:${user.id}`, refreshTok, { ex: 30 * 24 * 60 * 60 });
        res.cookie('refreshToken', refreshTok, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', maxAge: 30 * 24 * 60 * 60 * 1000 });
        return res.json({ accessToken, user: { id: user.id, username: user.username, email: user.email, full_name: user.full_name, avatar_url: user.avatar_url, dob: user.dob, sex: user.sex, country: user.country, height_cm: user.height_cm, weight_kg: user.weight_kg } });
      }

      // REGISTER mode: create new account (email must not already exist)
      if (existing.rows.length > 0) {
        // Account exists — just log them in
        const user = existing.rows[0];
        const accessToken = jwt.sign({ id: user.id, username: user.username }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
        const refreshTok  = jwt.sign({ id: user.id }, process.env.JWT_REFRESH_SECRET, { expiresIn: '30d' });
        await redis.set(`refresh:${user.id}`, refreshTok, { ex: 30 * 24 * 60 * 60 });
        res.cookie('refreshToken', refreshTok, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', maxAge: 30 * 24 * 60 * 60 * 1000 });
        return res.json({ accessToken, user: { id: user.id, username: user.username, email: user.email, full_name: user.full_name, avatar_url: user.avatar_url, dob: user.dob, sex: user.sex, country: user.country, height_cm: user.height_cm, weight_kg: user.weight_kg }, alreadyExists: true });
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
      const accessToken = jwt.sign({ id: user.id, username: user.username }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
      const refreshTok  = jwt.sign({ id: user.id }, process.env.JWT_REFRESH_SECRET, { expiresIn: '30d' });
      await redis.set(`refresh:${user.id}`, refreshTok, { ex: 30 * 24 * 60 * 60 });
      res.cookie('refreshToken', refreshTok, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', maxAge: 30 * 24 * 60 * 60 * 1000 });
      res.json({ accessToken, user: { id: user.id, username: user.username, email: user.email, full_name: user.full_name, avatar_url: user.avatar_url, dob: null, sex: null, country: null, height_cm: null, weight_kg: null } });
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
  body('username').trim().isLength({ min: 3 }).matches(/^[a-z0-9_]+$/).withMessage('Username: lowercase letters, numbers, underscores only'),
], async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
  try {
    const { email, password, fullName, username, phone, dob, country, sex, heightCm, weightKg } = req.body;

    // Require a verified email (set by /verify-email-otp). Prevents fake-email signups.
    const emailVerified = await consumeEmailVerified(email);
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
      `INSERT INTO users (id, email, password_hash, full_name, username, username_canonical, phone, dob, country, sex, height_cm, weight_kg, email_verified)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true) RETURNING *`,
      [userId, email, passwordHash, fullName, username, canon, phone || null, dob || null, country || null, sex || null, heightCm || null, weightKg || null]
    );
    const user = rows[0];
    const accessToken = jwt.sign({ id: user.id, username: user.username }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
    const refreshTok  = jwt.sign({ id: user.id }, process.env.JWT_REFRESH_SECRET, { expiresIn: '30d' });
    await redis.set(`refresh:${user.id}`, refreshTok, { ex: 30 * 24 * 60 * 60 });
    res.cookie('refreshToken', refreshTok, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', maxAge: 30 * 24 * 60 * 60 * 1000 });
    res.status(201).json({ accessToken, user: { id: user.id, username: user.username, email: user.email, full_name: user.full_name, avatar_url: user.avatar_url } });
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
          // Second factor (TOTP) — required once the admin has enabled it.
          if (admin.totp_enabled) {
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

      // Ban enforcement
      if (user.account_status === 'perm_banned') {
        return res.status(403).json({ error: 'This account has been permanently suspended.' + (user.ban_reason ? ` Reason: ${user.ban_reason}` : '') });
      }
      if (user.account_status === 'temp_banned') {
        if (user.banned_until && new Date(user.banned_until).getTime() > Date.now()) {
          return res.status(403).json({ error: `Account suspended until ${new Date(user.banned_until).toISOString().slice(0, 10)}.` + (user.ban_reason ? ` Reason: ${user.ban_reason}` : '') });
        }
        await pool.query("UPDATE users SET account_status='active', banned_until=NULL, ban_reason=NULL WHERE id=$1", [user.id]).catch(() => {});
      }

      const accessToken = jwt.sign({ id: user.id, username: user.username }, process.env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
      const refreshTok  = jwt.sign({ id: user.id }, process.env.JWT_REFRESH_SECRET, { expiresIn: '30d' });
      res.cookie('refreshToken', refreshTok, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', maxAge: 30 * 24 * 60 * 60 * 1000 });
      res.json({ accessToken, user: { id: user.id, username: user.username, email: user.email, full_name: user.full_name, avatar_url: user.avatar_url } });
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
      const u = await pool.query('SELECT id, password_hash FROM users WHERE email = $1', [email]);
      // Only meaningful for password accounts; always return a generic message (no email enumeration)
      if (u.rows.length > 0 && u.rows[0].password_hash) {
        const otp = generateOTP();
        await storeOTP(`reset:${email}`, otp);
        await sendOTPEmail(email, otp, 'reset'); // failures logged inside; never leak status here
        const resp = { message: 'If that email exists, a reset code has been sent.' };
        if (DEV_MODE) resp.devOtp = otp;
        return res.json(resp);
      }
      res.json({ message: 'If that email exists, a reset code has been sent.' });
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
      await redis.del(`refresh:${u.rows[0].id}`).catch(() => {}); // invalidate existing sessions
      res.json({ message: 'Password reset. Please log in.' });
    } catch (err) { next(err); }
  }
);

module.exports = router;
