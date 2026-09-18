const express = require('express');
const router = express.Router();
const { body, param, validationResult } = require('express-validator');
const pool = require('../config/database');
const redis = require('../config/redis');
const { authenticateToken, optionalAuth } = require('../middleware/auth');
const { canonicalUsername, isReservedUsername, usernameChangeBlock, validateUsername } = require('../utils/username');
const { purgeUser } = require('../services/purgeService');
const { MIN_AGE, isAdult } = require('../utils/age');
const { optimize, thumb } = require('../utils/cloudinaryUrl');

// Add feed/grid-optimized Cloudinary variants to a raw dream row.
const withThumbs = (d) => ({ ...d, image_url: optimize(d.image_url), thumb_url: thumb(d.image_url, 600) });
const cloudinary = require('cloudinary').v2;
const bcrypt = require('bcrypt');
const { generateOTP, storeOTP, verifyOTP } = require('../services/otpService');
const { sendOTPEmail } = require('../services/emailService');
const DEV_MODE = process.env.NODE_ENV === 'development';
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// GET /api/users/search?q=query — search users by username or full_name (public)
router.get('/search', async (req, res, next) => {
  try {
    const q = (req.query.q || '').trim();
    if (q.length < 1) return res.json({ users: [] });
    const { rows } = await pool.query(
      `SELECT id, username, full_name, avatar_url, bio, dream_streak
       FROM users
       WHERE public_profile = true AND (username ILIKE $1 OR full_name ILIKE $1)
       ORDER BY
         CASE WHEN username ILIKE $1 THEN 0 ELSE 1 END,
         dream_streak DESC
       LIMIT 15`,
      [`${q}%`]
    );
    res.json({ users: rows });
  } catch (err) { next(err); }
});

// GET /api/users/me — fresh current-user record (so the app reflects any
// server-side changes, e.g. an admin editing this user's username/email).
router.get('/me', authenticateToken, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, username, email, full_name, avatar_url, dob, sex, country,
              account_status, dream_streak,
              (password_hash IS NOT NULL) AS has_password
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });
    res.json({ user: rows[0] });
  } catch (err) { next(err); }
});

// PUT /api/users/onboarding — save the interest tags a user picks at signup.
// These seed the cold-start For You ranker, which scores candidate dreams by the
// overlap between a viewer's interests and each dream's symbols/themes. Until a
// user has enough activity for a real taste vector, this is the main signal — so
// an empty list (the old default) meant every new user got generic ranking.
router.put('/onboarding', authenticateToken, async (req, res, next) => {
  try {
    const raw = Array.isArray(req.body.interests) ? req.body.interests : [];
    const interests = [...new Set(
      raw
        .filter((s) => typeof s === 'string')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.length >= 2 && s.length <= 40)
    )].slice(0, 30); // dedupe, sanitize, cap
    await pool.query('UPDATE users SET onboarding_interests = $1 WHERE id = $2', [interests, req.user.id]);
    res.json({ ok: true, interests });
  } catch (err) { next(err); }
});

// GET /api/users/settings — the logged-in user's privacy/preference toggles
router.get('/settings', authenticateToken, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT public_profile, show_in_feed, allow_matches, push_enabled,
              reminder_enabled, reminder_hour, reminder_minute, weekly_report_enabled
         FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });
    res.json({ settings: rows[0] });
  } catch (err) { next(err); }
});

// PUT /api/users/settings — update any of the boolean preference toggles
router.put('/settings', authenticateToken, async (req, res, next) => {
  try {
    const allowed = ['public_profile', 'show_in_feed', 'allow_matches', 'push_enabled', 'reminder_enabled', 'weekly_report_enabled'];
    const updates = {};
    for (const k of allowed) if (typeof req.body[k] === 'boolean') updates[k] = req.body[k];

    // The reminder time is numeric, and it is validated rather than trusted: the
    // column has CHECK constraints, and an out-of-range value would otherwise
    // come back as a 500 instead of a clear 400. The minute is restricted to
    // 0/30 because that is what keeps the scheduler event-driven rather than
    // polling — see services/dreamReminderScheduler.js.
    if (req.body.reminder_hour !== undefined) {
      const h = Number(req.body.reminder_hour);
      if (!Number.isInteger(h) || h < 0 || h > 23) return res.status(400).json({ error: 'reminder_hour must be 0-23' });
      updates.reminder_hour = h;
    }
    if (req.body.reminder_minute !== undefined) {
      const m = Number(req.body.reminder_minute);
      if (m !== 0 && m !== 30) return res.status(400).json({ error: 'reminder_minute must be 0 or 30' });
      updates.reminder_minute = m;
    }

    if (!Object.keys(updates).length) return res.status(400).json({ error: 'No valid settings to update' });
    const fields = Object.keys(updates);
    const setClause = fields.map((f, i) => `${f} = $${i + 1}`).join(', ');
    const { rows } = await pool.query(
      `UPDATE users SET ${setClause}, updated_at = NOW() WHERE id = $${fields.length + 1}
       RETURNING public_profile, show_in_feed, allow_matches, push_enabled,
                 reminder_enabled, reminder_hour, reminder_minute, weekly_report_enabled`,
      [...Object.values(updates), req.user.id]
    );

    // A new slot must take effect now, not at the next 6-hour refresh — someone
    // who sets a reminder for 07:00 tomorrow expects it to arrive tomorrow.
    if ('reminder_enabled' in updates || 'reminder_hour' in updates || 'reminder_minute' in updates) {
      try { require('../services/dreamReminderScheduler').reschedule(); } catch (_) { /* scheduler not running in this process */ }
    }

    res.json({ settings: rows[0] });
  } catch (err) { next(err); }
});

// ── Account & Security ──────────────────────────────────────────────────────

// Change (or first-time set) password. Accounts that already have a password
// must prove they know the current one; Google-only accounts can set one freely.
router.put('/password', authenticateToken,
  [body('newPassword').isLength({ min: 8 }).withMessage('New password must be at least 8 characters')],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const { currentPassword = '', newPassword } = req.body;
      const u = (await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id])).rows[0];
      if (!u) return res.status(404).json({ error: 'User not found' });
      if (u.password_hash) {
        const ok = await bcrypt.compare(currentPassword, u.password_hash);
        if (!ok) return res.status(401).json({ error: 'Current password is incorrect' });
        if (currentPassword === newPassword) return res.status(400).json({ error: 'New password must be different from the current one' });
      }
      const hash = await bcrypt.hash(newPassword, 12);
      await pool.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [hash, req.user.id]);
      res.json({ message: u.password_hash ? 'Password changed.' : 'Password set.', hadPassword: !!u.password_hash });
    } catch (err) { next(err); }
  }
);

// Change email — step 1: verify identity, then send a code to the NEW address so
// we know the user actually controls it before switching.
router.post('/email/request', authenticateToken,
  [body('newEmail').isEmail().normalizeEmail()],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Enter a valid email address' });
    try {
      const newEmail = req.body.newEmail;
      const me = (await pool.query('SELECT email, password_hash FROM users WHERE id = $1', [req.user.id])).rows[0];
      if (!me) return res.status(404).json({ error: 'User not found' });
      if (me.email && me.email.toLowerCase() === newEmail.toLowerCase()) return res.status(400).json({ error: 'That is already your email' });
      if (me.password_hash) {
        const ok = await bcrypt.compare(req.body.currentPassword || '', me.password_hash);
        if (!ok) return res.status(401).json({ error: 'Current password is incorrect' });
      }
      const taken = await pool.query('SELECT 1 FROM users WHERE LOWER(email) = LOWER($1) AND id <> $2', [newEmail, req.user.id]);
      if (taken.rows.length) return res.status(409).json({ error: 'That email is already in use' });

      const otp = generateOTP();
      await storeOTP(`changeemail:${req.user.id}:${newEmail}`, otp);
      const delivery = await sendOTPEmail(newEmail, otp, 'verify');
      if (!DEV_MODE && !delivery.sent) return res.status(503).json({ error: 'Could not send the verification email. Please try again later.' });
      const resp = { message: 'A 6-digit code was sent to your new email.' };
      if (DEV_MODE) resp.devOtp = otp; // dev-only convenience
      res.json(resp);
    } catch (err) { next(err); }
  }
);

// Change email — step 2: confirm the code and switch the address.
router.post('/email/confirm', authenticateToken,
  [body('newEmail').isEmail().normalizeEmail(), body('otp').trim().isLength({ min: 6, max: 6 }).isNumeric()],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Enter the 6-digit code' });
    try {
      const { newEmail, otp } = req.body;
      const valid = await verifyOTP(`changeemail:${req.user.id}:${newEmail}`, otp);
      if (!valid) return res.status(400).json({ error: 'Invalid or expired code' });
      const taken = await pool.query('SELECT 1 FROM users WHERE LOWER(email) = LOWER($1) AND id <> $2', [newEmail, req.user.id]);
      if (taken.rows.length) return res.status(409).json({ error: 'That email is already in use' });
      const { rows } = await pool.query(
        'UPDATE users SET email = $1, email_verified = true, updated_at = NOW() WHERE id = $2 RETURNING email',
        [newEmail, req.user.id]
      );
      res.json({ message: 'Email updated.', email: rows[0].email });
    } catch (err) { next(err); }
  }
);

router.get('/profile/:username', optionalAuth, async (req, res, next) => {
  try {
    const { username } = req.params;
    // The cache key is viewer-agnostic, so it may only ever hold a response that
    // is safe for everyone. Ownership is not known until the user row loads, so
    // the cached value is fetched here but only served once that check passes.
    const cacheKey = `profile:${username}`;
    const cached = await redis.get(cacheKey).catch(() => null);

    const userResult = await pool.query(
      'SELECT id, username, full_name, avatar_url, bio, links, dream_streak, created_at, public_profile FROM users WHERE username = $1',
      [username]
    );

    if (userResult.rows.length === 0) return res.status(404).json({ error: 'User not found' });

    const user = userResult.rows[0];

    // "Public profile" is a real setting (PUT /api/users/settings), and this
    // endpoint used to ignore it entirely — so turning it off hid you from
    // search while leaving you fully readable by direct URL. GET /search has
    // always filtered on it; this now matches. The owner always sees their own.
    const viewerId = req.user?.id || null;
    if (user.public_profile === false && user.id !== viewerId) {
      return res.status(404).json({ error: 'User not found' });
    }

    // A cached response is only safe to serve to a non-owner.
    if (cached && user.id !== viewerId) return res.json(cached);

    // Anonymous posts must NOT appear on the author's public profile (would de-anonymize them).
    const [dreamCount, dreams, follow] = await Promise.all([
      pool.query('SELECT COUNT(*) FROM dreams WHERE user_id = $1 AND is_public = true AND is_anonymous = false', [user.id]),
      pool.query(
        'SELECT id, image_url, video_url, title, transcript, like_count, score, comment_count, is_public, is_anonymous, created_at FROM dreams WHERE user_id = $1 AND is_public = true AND is_anonymous = false ORDER BY created_at DESC LIMIT 30',
        [user.id]
      ),
      pool.query(
        `SELECT (SELECT COUNT(*) FROM follows WHERE following_id = $1)::int AS followers,
                (SELECT COUNT(*) FROM follows WHERE follower_id  = $1)::int AS following`,
        [user.id]
      ),
    ]);

    const response = {
      user: {
        ...user,
        avatar_url: optimize(user.avatar_url),
        dreamCount: parseInt(dreamCount.rows[0].count),
        followers: follow.rows[0].followers,
        following: follow.rows[0].following,
      },
      dreams: dreams.rows.map(withThumbs),
    };

    if (user.id !== viewerId) await redis.set(cacheKey, response, { ex: 900 }).catch(() => {});
    res.json(response);
  } catch (err) {
    next(err);
  }
});

// GET /api/users/:username/followers — users who follow :username
router.get('/:username/followers', authenticateToken, async (req, res, next) => {
  try {
    const u = await pool.query('SELECT id FROM users WHERE username = $1', [req.params.username]);
    if (!u.rows[0]) return res.status(404).json({ error: 'User not found' });
    const { rows } = await pool.query(
      `SELECT us.id, us.username, us.full_name, us.avatar_url, us.dream_streak
       FROM follows f JOIN users us ON us.id = f.follower_id
       WHERE f.following_id = $1
       ORDER BY f.created_at DESC LIMIT 300`,
      [u.rows[0].id]
    );
    res.json({ users: rows });
  } catch (err) { next(err); }
});

// GET /api/users/:username/following — users :username follows
router.get('/:username/following', authenticateToken, async (req, res, next) => {
  try {
    const u = await pool.query('SELECT id FROM users WHERE username = $1', [req.params.username]);
    if (!u.rows[0]) return res.status(404).json({ error: 'User not found' });
    const { rows } = await pool.query(
      `SELECT us.id, us.username, us.full_name, us.avatar_url, us.dream_streak
       FROM follows f JOIN users us ON us.id = f.following_id
       WHERE f.follower_id = $1
       ORDER BY f.created_at DESC LIMIT 300`,
      [u.rows[0].id]
    );
    res.json({ users: rows });
  } catch (err) { next(err); }
});

router.put(
  '/profile',
  authenticateToken,
  [
    // Loose bound only — the real format rules are enforced below, and ONLY when
    // the handle actually changes, so legacy accounts can still edit other fields.
    body('username')
      .optional()
      .trim()
      .isLength({ min: 3, max: 50 })
      .withMessage('Username must be 5–20 characters'),
    body('language')
      .optional()
      .trim()
      .escape()
      .isIn(['hindi', 'english', 'tamil', 'telugu', 'bengali', 'marathi', 'kannada', 'malayalam'])
      .withMessage('Invalid language'),
    body('avatarUrl')
      .optional()
      .trim()
      .isURL()
      .isLength({ max: 500 })
      .withMessage('Invalid avatar URL'),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

    try {
      const updates = {};
      if (req.body.username  != null) updates.username   = req.body.username;
      if (req.body.fullName  != null) updates.full_name  = req.body.fullName;
      if (req.body.language  != null) updates.language   = req.body.language;
      if (req.body.avatarUrl != null) updates.avatar_url = req.body.avatarUrl;
      if (req.body.bio       != null) updates.bio        = req.body.bio;
      if (req.body.links     != null) updates.links      = JSON.stringify(req.body.links);
      if (req.body.dob       != null) {
        // Age gate — same 18+ rule as registration (DPDP Act, under-18 = child).
        if (!isAdult(req.body.dob)) return res.status(403).json({ error: `You must be at least ${MIN_AGE} years old to use Hallune` });
        updates.dob = req.body.dob;
      }
      if (req.body.country   != null) updates.country    = req.body.country;
      if (req.body.sex       != null) updates.sex        = req.body.sex;

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ error: 'No fields to update' });
      }

      if (updates.username) {
        // Normalize to lowercase so casing can't create distinct handles
        const requested = String(updates.username).toLowerCase();
        updates.username = requested;

        const me = await pool.query('SELECT username, username_changed_at, dob, sex, country FROM users WHERE id = $1', [req.user.id]);
        const current = me.rows[0] || {};
        // A social/phone signup setting their handle for the FIRST time (still
        // finishing their profile) must NOT hit the once-a-month change limit —
        // that limit is only for established users renaming an existing handle.
        const settingUpProfile = !current.dob || !current.sex || !current.country;

        if (requested === current.username) {
          // No actual change — don't touch it (avoids resetting the cooldown)
          delete updates.username;
        } else {
          // 0) Enforce the format rules (5–20, letters+numbers+_, must include a
          //    letter) only on an actual change, so legacy handles aren't blocked.
          const fmtErr = validateUsername(requested);
          if (fmtErr) return res.status(400).json({ error: fmtErr });
          // 3) Reserved / famous names are off-limits
          if (isReservedUsername(requested)) {
            return res.status(403).json({ error: 'This username is reserved and cannot be used' });
          }
          // 1) Once-a-month rename limit — skipped during first-time profile setup.
          const block = settingUpProfile ? null : usernameChangeBlock(current.username_changed_at);
          if (block) {
            return res.status(429).json({
              error: `You can only change your username once a month. Try again in ${block.daysLeft} day${block.daysLeft === 1 ? '' : 's'} (on ${block.allowedAt.toISOString().slice(0, 10)}).`,
              allowedAt: block.allowedAt,
            });
          }
          // 2) No look-alikes: enforce exact + canonical uniqueness
          const canon = canonicalUsername(requested);
          const existing = await pool.query(
            'SELECT id FROM users WHERE (username = $1 OR username_canonical = $2) AND id != $3',
            [requested, canon, req.user.id]
          );
          if (existing.rows.length > 0) {
            return res.status(409).json({ error: 'That username (or a look-alike) is already taken' });
          }
          updates.username_canonical = canon;
          updates.username_changed_at = new Date();
        }
      }

      // The username may have been dropped as a no-op above; if nothing's left, return current profile.
      if (Object.keys(updates).length === 0) {
        const { rows } = await pool.query(
          'SELECT id, username, full_name, avatar_url, bio, links, language, dream_streak, dob, country, sex FROM users WHERE id = $1',
          [req.user.id]
        );
        return res.json({ user: rows[0] });
      }

      const fields = Object.keys(updates);
      const values = Object.values(updates);
      const setClause = fields.map((f, i) => `${f} = $${i + 1}`).join(', ');

      const { rows } = await pool.query(
        `UPDATE users SET ${setClause}, updated_at = NOW() WHERE id = $${fields.length + 1} RETURNING id, username, full_name, avatar_url, bio, links, language, dream_streak, dob, country, sex`,
        [...values, req.user.id]
      );

      await redis.del(`profile:${rows[0].username}`).catch(() => {});

      res.json({ user: rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/users/upload-avatar — upload base64 image to Cloudinary
router.post('/upload-avatar', authenticateToken, async (req, res, next) => {
  try {
    const { imageBase64 } = req.body;
    if (!imageBase64) return res.status(400).json({ error: 'No image provided' });
    const result = await cloudinary.uploader.upload(
      `data:image/jpeg;base64,${imageBase64}`,
      { folder: 'echo/avatars', transformation: [{ width: 400, height: 400, crop: 'fill', gravity: 'face' }] }
    );
    const { rows } = await pool.query(
      'UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2 RETURNING avatar_url',
      [result.secure_url, req.user.id]
    );
    res.json({ avatarUrl: rows[0].avatar_url });
  } catch (err) { next(err); }
});

// GET /api/users/my-dreams — user's own posted dreams with stats
router.get('/my-dreams', authenticateToken, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT d.id, d.title, d.transcript, d.image_url, d.video_url, d.mood, d.score,
              d.like_count, d.is_public, d.is_anonymous, d.comment_count, d.created_at,
              d.symbols, d.themes
       FROM dreams d
       WHERE d.user_id = $1
       ORDER BY d.created_at DESC`,
      [req.user.id]
    );
    res.json({ dreams: rows.map(withThumbs) });
  } catch (err) { next(err); }
});

// POST /api/users/:id/block — block a user (UGC policy); also severs follows
router.post('/:id/block', authenticateToken, param('id').isUUID(), async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid user ID' });
  try {
    const blockerId = req.user.id, blockedId = req.params.id;
    if (blockerId === blockedId) return res.status(400).json({ error: 'Cannot block yourself' });
    await pool.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [blockerId, blockedId]);
    await pool.query(
      'DELETE FROM follows WHERE (follower_id = $1 AND following_id = $2) OR (follower_id = $2 AND following_id = $1)',
      [blockerId, blockedId]
    );
    res.json({ blocked: true });
  } catch (err) { next(err); }
});

// DELETE /api/users/:id/block — unblock
router.delete('/:id/block', authenticateToken, param('id').isUUID(), async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid user ID' });
  try {
    await pool.query('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [req.user.id, req.params.id]);
    res.json({ blocked: false });
  } catch (err) { next(err); }
});

// POST /api/users/:id/report  { reason } — report a user to the moderation queue
router.post('/:id/report', authenticateToken, param('id').isUUID(),
  body('reason').optional().trim().isLength({ max: 500 }),
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid report' });
    try {
      if (req.user.id === req.params.id) return res.status(400).json({ error: 'Cannot report yourself' });
      await pool.query(
        `INSERT INTO reports (reporter_id, reported_user_id, reason) VALUES ($1, $2, $3)`,
        [req.user.id, req.params.id, (req.body.reason || 'user report').slice(0, 500)]
      );
      res.json({ reported: true });
    } catch (err) { next(err); }
  }
);

router.delete('/account', authenticateToken, async (req, res, next) => {
  try {
    // purgeUser also removes votes on the user's content and every Cloudinary
    // asset they own (dream AI images/audio/video + avatar) — the FK cascades
    // only cover the database rows.
    await purgeUser(req.user.id);
    res.clearCookie('refreshToken');
    res.json({ message: 'Account deleted successfully' });
  } catch (err) {
    next(err);
  }
});


// GET /api/users/me/report — the Dream Report.
//
// Settings has advertised "My Dream Report — sleep patterns & analytics" since
// launch, and tapping it opened an alert saying "Analytics coming soon." This
// is that, built from data the app was ALREADY computing on every dream: mood,
// symbols, themes, emotions. None of it needs a new AI call.
//
// Everything is normalised with LOWER() and trimmed, because the AI does not
// return a controlled vocabulary. Real values from one real account:
//   mysterious, Foreboding, Intense, Serenene, awe, bewildered, Euphoric
// Grouped raw, "Intense" and "intense" are two different moods and the report
// tells the user something false about themselves.
router.get('/me/report', authenticateToken, async (req, res, next) => {
  try {
    const uid = req.user.id;

    const totals = (await pool.query(
      `SELECT COUNT(*)::int                                          AS dreams,
              COUNT(*) FILTER (WHERE is_public)::int                 AS public_dreams,
              COUNT(*) FILTER (WHERE NOT is_public)::int             AS private_dreams,
              COUNT(*) FILTER (WHERE image_url IS NOT NULL)::int     AS with_image,
              MIN(created_at)::date::text                            AS first_dream,
              MAX(created_at)::date::text                            AS last_dream,
              COUNT(DISTINCT created_at::date)::int                  AS days_journalled
         FROM dreams WHERE user_id = $1`,
      [uid]
    )).rows[0];

    // Nothing to report on yet. Returning an explicit flag rather than a page of
    // zeroes lets the apps show an invitation instead of an empty dashboard.
    if (!totals.dreams) {
      return res.json({ report: { empty: true, totals, symbols: [], moods: [], themes: [], byWeekday: [], byHour: [], streak: 0 } });
    }

    const list = async (sql) => (await pool.query(sql, [uid])).rows;

    const [symbols, moods, themes, byWeekday, byHour, streakRow] = await Promise.all([
      list(`SELECT LOWER(TRIM(s)) AS label, COUNT(*)::int AS count
              FROM dreams d, unnest(d.symbols) s
             WHERE d.user_id = $1 AND TRIM(s) <> ''
             GROUP BY 1 ORDER BY count DESC, label ASC LIMIT 12`),
      list(`SELECT LOWER(TRIM(mood)) AS label, COUNT(*)::int AS count
              FROM dreams WHERE user_id = $1 AND mood IS NOT NULL AND TRIM(mood) <> ''
             GROUP BY 1 ORDER BY count DESC, label ASC LIMIT 8`),
      list(`SELECT LOWER(TRIM(t)) AS label, COUNT(*)::int AS count
              FROM dreams d, unnest(d.themes) t
             WHERE d.user_id = $1 AND TRIM(t) <> ''
             GROUP BY 1 ORDER BY count DESC, label ASC LIMIT 8`),
      // Weekday and hour in IST, like everything else that renders a time here.
      list(`SELECT EXTRACT(DOW FROM created_at AT TIME ZONE 'Asia/Kolkata')::int AS label,
                   COUNT(*)::int AS count
              FROM dreams WHERE user_id = $1 GROUP BY 1 ORDER BY 1`),
      list(`SELECT EXTRACT(HOUR FROM created_at AT TIME ZONE 'Asia/Kolkata')::int AS label,
                   COUNT(*)::int AS count
              FROM dreams WHERE user_id = $1 GROUP BY 1 ORDER BY 1`),
      pool.query('SELECT dream_streak FROM users WHERE id = $1', [uid]).then((r) => r.rows[0]),
    ]);

    res.json({
      report: {
        empty: false,
        totals,
        streak: streakRow ? streakRow.dream_streak : 0,
        // Only symbols seen more than once are a PATTERN. The apps lead with
        // these; a list of things you dreamt once is just a list.
        recurring: symbols.filter((x) => x.count > 1),
        symbols,
        moods,
        themes,
        byWeekday,
        byHour,
      },
    });
  } catch (err) { next(err); }
});

module.exports = router;
