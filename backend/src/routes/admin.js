const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const isDevDB = !process.env.DATABASE_URL || process.env.DATABASE_URL.includes('[password]') || process.env.DATABASE_URL.includes('[project]');
const pool = isDevDB ? require('../config/devDatabase') : require('../config/database');
const DEV_MODE = process.env.NODE_ENV === 'development';
const redis = DEV_MODE ? require('../config/devRedis') : require('../config/redis');
const { authenticateAdmin, requireRole } = require('../middleware/adminAuth');
const { getSettings, invalidate } = require('../services/appSettings');
const { canonicalUsername, isReservedUsername } = require('../utils/username');
const { logAudit } = require('../services/auditService');
const { purgeDream, purgeUser } = require('../services/purgeService');
const { emitToUser, emitToAdmin, emitToStaff } = require('../socket');
const { getOpenSessionId, touchSession, endOpenSession } = require('../services/supportSessions');
const logger = require('../config/logger');

// Every route below requires a valid admin token.
router.use(authenticateAdmin);

// Role tiers: superadmin/admin use the full admin console; 'manager' is the
// restricted management team; 'support' only handles the customer inbox.
// adminOnly blocks managers from sensitive ops; notSupport keeps support
// agents out of user management, dashboards and moderation entirely.
const ADMIN_ROLES = ['superadmin', 'admin'];
const adminOnly = requireRole('superadmin', 'admin');
const notSupport = requireRole('superadmin', 'admin', 'manager');

// ── current admin ───────────────────────────────────────────────────────────
router.get('/me', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, username, email, full_name, role, is_active, last_login_at, created_at, totp_enabled FROM admins WHERE id = $1',
      [req.admin.id]
    );
    res.json({ admin: rows[0] || req.admin });
  } catch (_) { res.json({ admin: req.admin }); }
});

// ═══════════════════════════════ MANAGEMENT ═════════════════════════════════

// List / search users
router.get('/users', notSupport, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = 25;
    const offset = (page - 1) * limit;
    const q = (req.query.search || '').trim();
    const params = [];
    let where = '';
    if (q) {
      params.push(`%${q}%`);
      where = `WHERE u.username ILIKE $1 OR u.email ILIKE $1 OR u.full_name ILIKE $1`;
    }
    const { rows } = await pool.query(
      `SELECT u.id, u.username, u.email, u.full_name, u.avatar_url, u.account_status,
              u.banned_until, u.ban_reason, u.ai_daily_limit, u.created_at,
              (SELECT COUNT(*) FROM dreams d WHERE d.user_id = u.id) AS dream_count
       FROM users u
       ${where}
       ORDER BY u.created_at DESC
       LIMIT ${limit} OFFSET ${offset}`,
      params
    );
    res.json({ users: rows, page, hasMore: rows.length === limit });
  } catch (err) { next(err); }
});

// User detail
router.get('/users/:id', notSupport, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, username, email, full_name, avatar_url, account_status, banned_until,
              ban_reason, ai_daily_limit, dream_streak, country, created_at
       FROM users WHERE id = $1`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });
    const dreams = await pool.query(
      'SELECT id, title, is_public, like_count, created_at FROM dreams WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10',
      [req.params.id]
    );
    const counts = await pool.query(
      `SELECT
         (SELECT COUNT(*) FROM dreams WHERE user_id = $1) AS dreams,
         (SELECT COUNT(*) FROM follows WHERE following_id = $1) AS followers,
         (SELECT COUNT(*) FROM reports WHERE reported_user_id = $1) AS reports_against`,
      [req.params.id]
    ).catch(() => ({ rows: [{ dreams: 0, followers: 0, reports_against: 0 }] }));
    res.json({ user: rows[0], recentDreams: dreams.rows, counts: counts.rows[0] });
  } catch (err) { next(err); }
});

// Ban (temp or permanent)
router.post('/users/:id/ban', notSupport, async (req, res, next) => {
  try {
    const { type, days, reason } = req.body; // type: 'temp' | 'perm'
    if (!['temp', 'perm'].includes(type)) return res.status(400).json({ error: 'type must be temp or perm' });
    // Management team may only issue temporary bans.
    if (type === 'perm' && !ADMIN_ROLES.includes(req.admin.role)) {
      return res.status(403).json({ error: 'Only admins can permanently ban users' });
    }
    let status, until = null;
    if (type === 'perm') {
      status = 'perm_banned';
    } else {
      const d = Math.max(1, parseInt(days) || 7);
      until = new Date(Date.now() + d * 24 * 60 * 60 * 1000);
      status = 'temp_banned';
    }
    const { rows } = await pool.query(
      `UPDATE users SET account_status = $1, banned_until = $2, ban_reason = $3
       WHERE id = $4 RETURNING id, username, account_status, banned_until, ban_reason`,
      [status, until, (reason || '').slice(0, 500), req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });
    logAudit(req.admin, type === 'perm' ? 'ban_permanent' : 'ban_temp', { targetType: 'user', targetId: req.params.id, detail: `@${rows[0].username}${reason ? ` — ${reason}` : ''}` });
    res.json({ user: rows[0] });
  } catch (err) { next(err); }
});

// Unban
router.post('/users/:id/unban', notSupport, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `UPDATE users SET account_status = 'active', banned_until = NULL, ban_reason = NULL
       WHERE id = $1 RETURNING id, username, account_status`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });
    logAudit(req.admin, 'unban', { targetType: 'user', targetId: req.params.id, detail: `@${rows[0].username}` });
    res.json({ user: rows[0] });
  } catch (err) { next(err); }
});

// Edit a user's credentials (username / email / password) — admins only
router.put('/users/:id/credentials', adminOnly,
  [
    body('username').optional().trim().isLength({ min: 3, max: 30 }).matches(/^[a-z0-9_]+$/).withMessage('Username: lowercase letters, numbers, underscores only (no spaces)'),
    body('email').optional().isEmail().normalizeEmail().withMessage('Enter a valid email'),
    body('password').optional().isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const id = req.params.id;
      const updates = {};
      if (req.body.username != null) {
        const uname = req.body.username.toLowerCase();
        if (isReservedUsername(uname)) return res.status(403).json({ error: 'That username is reserved' });
        const canon = canonicalUsername(uname);
        const dupe = await pool.query('SELECT id FROM users WHERE (username = $1 OR username_canonical = $2) AND id <> $3', [uname, canon, id]);
        if (dupe.rows.length) return res.status(409).json({ error: 'That username (or a look-alike) is already taken' });
        updates.username = uname;
        updates.username_canonical = canon;
      }
      if (req.body.email != null) {
        const dupe = await pool.query('SELECT id FROM users WHERE email = $1 AND id <> $2', [req.body.email, id]);
        if (dupe.rows.length) return res.status(409).json({ error: 'Email already in use' });
        updates.email = req.body.email;
      }
      if (req.body.password) updates.password_hash = await bcrypt.hash(req.body.password, 12);
      if (!Object.keys(updates).length) return res.status(400).json({ error: 'Nothing to update' });

      const fields = Object.keys(updates);
      const setClause = fields.map((f, i) => `${f} = $${i + 1}`).join(', ');
      const { rows } = await pool.query(
        `UPDATE users SET ${setClause}, updated_at = NOW() WHERE id = $${fields.length + 1}
         RETURNING id, username, email, full_name`,
        [...Object.values(updates), id]
      );
      if (!rows[0]) return res.status(404).json({ error: 'User not found' });
      // If the password changed, invalidate refresh sessions.
      if (updates.password_hash) await redis.del(`refresh:${id}`).catch(() => {});
      logAudit(req.admin, 'edit_user_credentials', { targetType: 'user', targetId: id, detail: Object.keys(updates).filter((k) => k !== 'username_canonical').join(', ') });
      res.json({ user: rows[0] });
    } catch (err) { next(err); }
  }
);

// Set per-user AI daily limit (null = use app default) — admins only
router.post('/users/:id/ai-limit', adminOnly, async (req, res, next) => {
  try {
    let { limit } = req.body;
    limit = limit === null || limit === '' ? null : Math.max(0, parseInt(limit));
    if (limit !== null && Number.isNaN(limit)) return res.status(400).json({ error: 'Invalid limit' });
    const { rows } = await pool.query(
      'UPDATE users SET ai_daily_limit = $1 WHERE id = $2 RETURNING id, username, ai_daily_limit',
      [limit, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });
    logAudit(req.admin, 'set_ai_limit', { targetType: 'user', targetId: req.params.id, detail: `@${rows[0].username} → ${limit === null ? 'default' : limit}` });
    res.json({ user: rows[0] });
  } catch (err) { next(err); }
});

// Delete a user. purgeUser also removes votes on their content and all their
// Cloudinary media (dream assets + avatar), which the FK cascades can't reach.
router.delete('/users/:id', requireRole('superadmin', 'admin'), async (req, res, next) => {
  try {
    const existed = await purgeUser(req.params.id);
    if (!existed) return res.status(404).json({ error: 'User not found' });
    logAudit(req.admin, 'delete_user', { targetType: 'user', targetId: req.params.id });
    res.json({ deleted: true });
  } catch (err) { next(err); }
});

// Create a new user (admin-issued credentials)
router.post('/users', adminOnly,
  [
    body('username').trim().isLength({ min: 3, max: 30 }).matches(/^[a-z0-9_]+$/).withMessage('Username: lowercase letters, numbers, underscores only (no spaces)'),
    body('email').isEmail().normalizeEmail().withMessage('Enter a valid email'),
    body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const { username, email, password, fullName } = req.body;
      const canon = canonicalUsername(username);
      const dupe = await pool.query(
        'SELECT id FROM users WHERE email=$1 OR username=$2 OR username_canonical=$3',
        [email, username, canon]
      );
      if (dupe.rows.length) return res.status(409).json({ error: 'Email or username (or look-alike) already taken' });
      const hash = await bcrypt.hash(password, 12);
      const { rows } = await pool.query(
        `INSERT INTO users (id, email, password_hash, full_name, username, username_canonical, email_verified)
         VALUES ($1,$2,$3,$4,$5,$6,true)
         RETURNING id, username, email, full_name, created_at`,
        [uuidv4(), email, hash, fullName || username, username, canon]
      );
      await require('../services/coinService').grantSignupBonus(rows[0].id).catch(() => {}); // one-time welcome coins (new account only)
      logAudit(req.admin, 'create_user', { targetType: 'user', targetId: rows[0].id, detail: `@${rows[0].username}` });
      res.status(201).json({ user: rows[0] });
    } catch (err) { next(err); }
  }
);

// ═══════════════════════════════ DASHBOARD ══════════════════════════════════

router.get('/dashboard', adminOnly, async (req, res, next) => {
  try {
    const [totals, ratings, bugs, settings, coins, push, revenue] = await Promise.all([
      pool.query(`SELECT
        (SELECT COUNT(*) FROM users) AS total_users,
        (SELECT COUNT(*) FROM users WHERE created_at > NOW() - INTERVAL '7 days') AS new_users_7d,
        (SELECT COUNT(*) FROM users WHERE created_at > NOW() - INTERVAL '24 hours') AS new_users_24h,
        (SELECT COUNT(*) FROM dreams) AS total_dreams,
        (SELECT COUNT(*) FROM dreams WHERE is_public = true) AS public_dreams,
        (SELECT COUNT(*) FROM users WHERE account_status <> 'active') AS banned_users`),
      pool.query('SELECT COUNT(*) AS n, COALESCE(AVG(rating),0) AS avg FROM app_ratings'),
      pool.query("SELECT COUNT(*) AS open FROM bug_reports WHERE status = 'open'"),
      getSettings(),
      pool.query('SELECT COALESCE(SUM(balance),0)::bigint AS circulation, COUNT(*) FILTER (WHERE balance > 0)::int AS holders FROM wallets').catch(() => ({ rows: [{ circulation: 0, holders: 0 }] })),
      pool.query("SELECT COUNT(*)::int AS audience FROM users WHERE push_enabled = true AND expo_push_token IS NOT NULL").catch(() => ({ rows: [{ audience: 0 }] })),
      pool.query(`SELECT COALESCE(SUM(p.price_cents),0)::bigint AS total_cents,
                         COALESCE(SUM(p.price_cents) FILTER (WHERE t.created_at > NOW() - INTERVAL '7 days'),0)::bigint AS week_cents,
                         COUNT(*)::int AS purchases
                  FROM transactions t JOIN coin_packs p ON p.id::text = t.reference_id
                  WHERE t.type = 'purchase'`).catch(() => ({ rows: [{ total_cents: 0, week_cents: 0, purchases: 0 }] })),
    ]);
    const mem = process.memoryUsage();
    res.json({
      totals: totals.rows[0],
      ratings: { count: Number(ratings.rows[0].n), average: Number(ratings.rows[0].avg).toFixed(2) },
      bugs: { open: Number(bugs.rows[0].open) },
      coins: { circulation: Number(coins.rows[0].circulation), holders: coins.rows[0].holders },
      push: { audience: push.rows[0].audience },
      revenue: { totalCents: Number(revenue.rows[0].total_cents), weekCents: Number(revenue.rows[0].week_cents), purchases: revenue.rows[0].purchases },
      health: {
        status: 'ok',
        uptimeSec: Math.round(process.uptime()),
        memMB: Math.round(mem.rss / 1024 / 1024),
        nodeEnv: process.env.NODE_ENV || 'development',
      },
      settings,
    });
  } catch (err) { next(err); }
});

// Every other admin route declares a role; this one declared none, so a
// `support` account could read it. Not secret (maintenance flags and the AI
// daily limit) but the inconsistency is the bug — PUT is superadmin-only.
router.get('/settings', notSupport, async (req, res, next) => {
  try { res.json({ settings: await getSettings() }); } catch (err) { next(err); }
});

router.put('/settings', requireRole('superadmin'), async (req, res, next) => {
  try {
    const allowed = ['maintenance_mode', 'app_enabled', 'maintenance_message', 'default_ai_daily_limit'];
    const updates = {};
    for (const k of allowed) if (req.body[k] !== undefined) updates[k] = req.body[k];
    if (!Object.keys(updates).length) return res.status(400).json({ error: 'No settings to update' });
    const fields = Object.keys(updates);
    const setClause = fields.map((f, i) => `${f} = $${i + 1}`).join(', ');
    const { rows } = await pool.query(
      `UPDATE app_settings SET ${setClause}, updated_at = NOW() WHERE id = 1 RETURNING *`,
      Object.values(updates)
    );
    invalidate();
    logAudit(req.admin, 'update_settings', { targetType: 'settings', detail: JSON.stringify(updates).slice(0, 300) });
    res.json({ settings: rows[0] });
  } catch (err) { next(err); }
});

// Bug reports
router.get('/bugs', async (req, res, next) => {
  try {
    const status = req.query.status;
    const params = [];
    let where = '';
    if (status) { params.push(status); where = 'WHERE b.status = $1'; }
    const { rows } = await pool.query(
      `SELECT b.id, b.title, b.description, b.status, b.created_at, u.username
       FROM bug_reports b LEFT JOIN users u ON u.id = b.user_id
       ${where} ORDER BY b.created_at DESC LIMIT 100`,
      params
    );
    res.json({ bugs: rows });
  } catch (err) { next(err); }
});

router.put('/bugs/:id', async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!['open', 'in_progress', 'resolved'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
    const { rows } = await pool.query('UPDATE bug_reports SET status = $1 WHERE id = $2 RETURNING *', [status, req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json({ bug: rows[0] });
  } catch (err) { next(err); }
});

// ═══════════════════════════════ ANALYTICS ══════════════════════════════════

router.get('/analytics', adminOnly, async (req, res, next) => {
  try {
    const [signups, dreamsDaily, ratingDist, topDreams] = await Promise.all([
      pool.query(`SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day, COUNT(*) AS n
                  FROM users WHERE created_at > NOW() - INTERVAL '14 days'
                  GROUP BY 1 ORDER BY 1`),
      pool.query(`SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day, COUNT(*) AS n
                  FROM dreams WHERE created_at > NOW() - INTERVAL '14 days'
                  GROUP BY 1 ORDER BY 1`),
      pool.query('SELECT rating, COUNT(*) AS n FROM app_ratings GROUP BY rating ORDER BY rating'),
      pool.query(`SELECT d.id, d.title, d.like_count, u.username
                  FROM dreams d JOIN users u ON u.id = d.user_id
                  WHERE d.is_public = true ORDER BY d.like_count DESC NULLS LAST LIMIT 10`),
    ]);
    res.json({
      signups: signups.rows,
      dreamsDaily: dreamsDaily.rows,
      ratingDistribution: ratingDist.rows,
      topDreams: topDreams.rows,
    });
  } catch (err) { next(err); }
});

// ═══════════════════════════ CHAT — USER SUPPORT ════════════════════════════

router.get('/support/threads', async (req, res, next) => {
  try {
    // `triage` = the most urgent UNANSWERED escalation in this thread, so the
    // inbox can lead with billing/safety instead of strict recency.
    // Include users who are WAITING (tapped "Talk to the team", open session) even
    // before they've typed a message — otherwise a waiting user is invisible here
    // and the agent can only catch the fleeting popup. `waiting` sorts them first.
    const { rows } = await pool.query(
      `SELECT u.id AS user_id, u.username, u.avatar_url,
              last.body AS last_body, last.created_at AS last_at, last.sender AS last_sender,
              (SELECT COUNT(*) FROM support_messages m2 WHERE m2.user_id = u.id AND m2.sender = 'user' AND m2.read_by_admin = false) AS unread,
              s.status AS session_status, s.accepted_at,
              (s.status = 'open' AND s.accepted_at IS NULL) AS waiting,
              tri.bot_reason, tri.bot_priority, tri.bot_sources, tri.bot_top_score
       FROM (
         SELECT user_id FROM support_messages
         UNION
         SELECT user_id FROM support_sessions WHERE status = 'open'
       ) t
       JOIN users u ON u.id = t.user_id
       LEFT JOIN LATERAL (SELECT body, created_at, sender FROM support_messages m WHERE m.user_id = u.id ORDER BY created_at DESC LIMIT 1) last ON true
       LEFT JOIN LATERAL (SELECT status, accepted_at, started_at FROM support_sessions ss WHERE ss.user_id = u.id ORDER BY started_at DESC LIMIT 1) s ON true
       LEFT JOIN LATERAL (
         SELECT bot_reason, bot_priority, bot_sources, bot_top_score
           FROM support_messages m3
          WHERE m3.user_id = u.id AND m3.sender = 'user'
            AND m3.read_by_admin = false AND m3.bot_priority IS NOT NULL
          ORDER BY m3.bot_priority DESC, m3.created_at ASC
          LIMIT 1
       ) tri ON true
       ORDER BY (s.status = 'open' AND s.accepted_at IS NULL) DESC,
                COALESCE(tri.bot_priority, -1) DESC,
                COALESCE(last.created_at, s.started_at) DESC`
    );
    res.json({ threads: rows });
  } catch (err) { next(err); }
});

router.get('/support/threads/:userId', async (req, res, next) => {
  try {
    // Show the CURRENT conversation (latest session) so "ended" reflects here too.
    const sess = await pool.query(
      'SELECT id, status, accepted_at FROM support_sessions WHERE user_id = $1 ORDER BY started_at DESC LIMIT 1',
      [req.params.userId]
    );
    const session = sess.rows[0] || null;
    const messages = session
      ? (await pool.query(
          'SELECT id, sender, body, created_at FROM support_messages WHERE session_id = $1 ORDER BY created_at ASC LIMIT 500',
          [session.id])).rows
      : [];
    await pool.query('UPDATE support_messages SET read_by_admin = true WHERE user_id = $1 AND sender = $2', [req.params.userId, 'user']);
    // waiting = open but no agent has accepted yet → the inbox shows "Accept".
    res.json({ messages, sessionStatus: session?.status || 'none', accepted: !!session?.accepted_at });
  } catch (err) { next(err); }
});

// End the live chat — closes it for the user AND clears it here. The user's next
// message opens a fresh session; the closed one moves to their history.
router.post('/support/threads/:userId/end', async (req, res, next) => {
  try {
    const closedId = await endOpenSession(req.params.userId, req.admin.id);
    if (!closedId) return res.json({ ok: true, alreadyClosed: true });
    emitToUser(req.params.userId, 'support:ended', { by: req.admin.full_name || req.admin.username || 'the team' });
    emitToStaff('support:closed', { userId: req.params.userId });
    logAudit(req.admin, 'end_support_chat', { targetType: 'user', targetId: req.params.userId });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.post('/support/threads/:userId', async (req, res, next) => {
  try {
    const body = (req.body.body || '').trim();
    if (!body) return res.status(400).json({ error: 'Message required' });
    // Reply into the live session (reopening a fresh one if the last was ended).
    const sid = await getOpenSessionId(req.params.userId);
    const { rows } = await pool.query(
      `INSERT INTO support_messages (user_id, session_id, admin_id, sender, body, read_by_admin)
       VALUES ($1, $2, $3, 'admin', $4, true) RETURNING id, sender, body, created_at`,
      [req.params.userId, sid, req.admin.id, body.slice(0, 2000)]
    );
    touchSession(sid);
    // Replying implies the agent has joined — mark accepted so a waiting user
    // flips to "connected" (and stays so on reload).
    await pool.query("UPDATE support_sessions SET accepted_at = COALESCE(accepted_at, NOW()) WHERE id = $1", [sid]);
    emitToUser(req.params.userId, 'support:new', { message: rows[0] });
    require('../services/pushService').pushToUser(req.params.userId, {
      title: 'Hallune Support',
      body: body.slice(0, 178),
      data: { type: 'support' },
    }).catch(() => {});
    res.status(201).json({ message: rows[0] });
  } catch (err) { next(err); }
});

// A staff member "accepts" a live support request. The user immediately sees an
// "an agent has joined" confirmation (real support-desk feel), and every other
// admin console clears its popup for this user since it's now being handled.
router.post('/support/threads/:userId/accept', async (req, res, next) => {
  try {
    const agent = req.admin.full_name || req.admin.username || 'The team';
    // Persist the accept so the user stays "connected" on reload, not only via the
    // live event — flips them out of the "connecting…" waiting state.
    await pool.query(
      "UPDATE support_sessions SET accepted_at = COALESCE(accepted_at, NOW()) WHERE user_id = $1 AND status = 'open'",
      [req.params.userId]
    );
    emitToUser(req.params.userId, 'support:accepted', { agent });
    emitToStaff('support:claimed', { userId: req.params.userId, agent, byAdminId: req.admin.id });
    res.json({ ok: true, agent });
  } catch (err) { next(err); }
});

// A user's PAST (closed) conversations — the agent's per-user history.
router.get('/support/threads/:userId/sessions', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT s.id, s.started_at, s.ended_at,
              (SELECT body FROM support_messages m WHERE m.session_id = s.id AND m.sender = 'user' ORDER BY created_at ASC LIMIT 1) AS first_message,
              (SELECT COUNT(*) FROM support_messages m WHERE m.session_id = s.id) AS message_count
         FROM support_sessions s
        WHERE s.user_id = $1 AND s.status = 'closed'
        ORDER BY s.ended_at DESC NULLS LAST, s.started_at DESC
        LIMIT 50`,
      [req.params.userId]
    );
    res.json({ sessions: rows });
  } catch (err) { next(err); }
});

// One past conversation's messages (read-only) for the agent.
router.get('/support/session/:sessionId', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, sender, body, created_at FROM support_messages WHERE session_id = $1 ORDER BY created_at ASC LIMIT 500',
      [req.params.sessionId]
    );
    res.json({ messages: rows });
  } catch (err) { next(err); }
});

// ═══════════════════════════ CHAT — STAFF ROOM ══════════════════════════════

router.get('/staff/messages', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT s.id, s.body, s.created_at, a.username AS admin_username, s.admin_id
       FROM staff_messages s LEFT JOIN admins a ON a.id = s.admin_id
       ORDER BY s.created_at ASC LIMIT 500`
    );
    res.json({ messages: rows });
  } catch (err) { next(err); }
});

router.post('/staff/messages', async (req, res, next) => {
  try {
    const body = (req.body.body || '').trim();
    if (!body) return res.status(400).json({ error: 'Message required' });
    const { rows } = await pool.query(
      `INSERT INTO staff_messages (admin_id, body) VALUES ($1, $2)
       RETURNING id, body, created_at`,
      [req.admin.id, body.slice(0, 2000)]
    );
    const staffMsg = { ...rows[0], admin_username: req.admin.username, admin_id: req.admin.id };
    emitToStaff('staff:new', { message: staffMsg });
    res.status(201).json({ message: staffMsg });
  } catch (err) { next(err); }
});

// ═══════════════════════════════ PROFILE ════════════════════════════════════

// Update own profile (full name / username / email)
router.put('/profile',
  [
    body('username').optional().trim().isLength({ min: 3, max: 50 }).matches(/^[a-z0-9_]+$/),
    body('email').optional().isEmail().normalizeEmail(),
    body('fullName').optional().trim().isLength({ max: 100 }),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const updates = {};
      if (req.body.username != null) updates.username = req.body.username.toLowerCase();
      if (req.body.email != null) updates.email = req.body.email;
      if (req.body.fullName != null) updates.full_name = req.body.fullName;
      if (!Object.keys(updates).length) return res.status(400).json({ error: 'Nothing to update' });

      // Uniqueness against other admins
      if (updates.username || updates.email) {
        const dupe = await pool.query(
          'SELECT id FROM admins WHERE id <> $1 AND (username = $2 OR email = $3)',
          [req.admin.id, updates.username || '', updates.email || '']
        );
        if (dupe.rows.length) return res.status(409).json({ error: 'Username or email already in use' });
      }

      const fields = Object.keys(updates);
      const setClause = fields.map((f, i) => `${f} = $${i + 1}`).join(', ');
      const { rows } = await pool.query(
        `UPDATE admins SET ${setClause} WHERE id = $${fields.length + 1}
         RETURNING id, username, email, full_name, role`,
        [...Object.values(updates), req.admin.id]
      );
      logAudit(req.admin, 'update_own_profile', { targetType: 'admin', targetId: req.admin.id });
      res.json({ admin: rows[0] });
    } catch (err) { next(err); }
  }
);

// Change own password
router.post('/profile/password',
  [body('newPassword').isLength({ min: 8 })],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'New password must be at least 8 characters' });
    try {
      const { currentPassword, newPassword } = req.body;
      const { rows } = await pool.query('SELECT password_hash FROM admins WHERE id = $1', [req.admin.id]);
      if (!rows[0]) return res.status(404).json({ error: 'Admin not found' });
      const ok = await bcrypt.compare(currentPassword || '', rows[0].password_hash);
      if (!ok) return res.status(401).json({ error: 'Current password is incorrect' });
      const hash = await bcrypt.hash(newPassword, 12);
      await pool.query('UPDATE admins SET password_hash = $1 WHERE id = $2', [hash, req.admin.id]);
      logger.info('Admin changed own password', { admin: req.admin.username });
      res.json({ ok: true });
    } catch (err) { next(err); }
  }
);

// ═══════════════════════════════ MODERATION ═════════════════════════════════

// List reports (reported + AI-flagged content)
router.get('/reports', notSupport, async (req, res, next) => {
  try {
    const status = req.query.status || 'pending';
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = 30;
    const offset = (page - 1) * limit;
    const { rows } = await pool.query(
      `SELECT r.id, r.reason, r.status, r.created_at, r.evidence,
              r.dream_id, d.title AS dream_title, d.transcript, d.is_public, d.image_url,
              r.comment_id, c.content AS comment_content,
              -- A DM or profile report carries neither a dream nor a comment, and
              -- was previously labelled 'dream', which offered moderators dream
              -- actions for content that does not exist.
              CASE WHEN r.comment_id IS NOT NULL THEN 'comment'
                   WHEN r.dream_id IS NOT NULL THEN 'dream'
                   WHEN r.evidence IS NOT NULL THEN 'message'
                   ELSE 'user' END AS kind,
              ru.username AS reported_username, ru.id AS reported_user_id, ru.account_status,
              rep.username AS reporter_username
       FROM reports r
       LEFT JOIN dreams d ON d.id = r.dream_id
       LEFT JOIN comments c ON c.id = r.comment_id
       LEFT JOIN users ru ON ru.id = r.reported_user_id
       LEFT JOIN users rep ON rep.id = r.reporter_id
       WHERE ($1 = 'all' OR r.status = $1)
       ORDER BY r.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      [status]
    );
    res.json({ reports: rows, page, hasMore: rows.length === limit });
  } catch (err) { next(err); }
});

// Dismiss a report (content is fine)
router.post('/reports/:id/dismiss', notSupport, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      "UPDATE reports SET status = 'reviewed' WHERE id = $1 RETURNING id, status",
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Report not found' });
    logAudit(req.admin, 'dismiss_report', { targetType: 'report', targetId: req.params.id });
    res.json({ report: rows[0] });
  } catch (err) { next(err); }
});

// Take down the reported dream (unpublish) and mark the report actioned
router.post('/reports/:id/remove-dream', notSupport, async (req, res, next) => {
  try {
    const r = await pool.query('SELECT dream_id FROM reports WHERE id = $1', [req.params.id]);
    if (!r.rows[0]) return res.status(404).json({ error: 'Report not found' });
    if (r.rows[0].dream_id) {
      await pool.query('UPDATE dreams SET is_public = false WHERE id = $1', [r.rows[0].dream_id]);
    }
    await pool.query("UPDATE reports SET status = 'actioned' WHERE id = $1", [req.params.id]);
    logAudit(req.admin, 'remove_dream', { targetType: 'dream', targetId: r.rows[0].dream_id });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// Take down the reported comment (delete it) and mark the report actioned
router.post('/reports/:id/remove-comment', notSupport, async (req, res, next) => {
  try {
    const r = await pool.query('SELECT comment_id FROM reports WHERE id = $1', [req.params.id]);
    if (!r.rows[0]) return res.status(404).json({ error: 'Report not found' });
    if (r.rows[0].comment_id) {
      await pool.query('DELETE FROM comments WHERE id = $1', [r.rows[0].comment_id]);
    }
    await pool.query("UPDATE reports SET status = 'actioned' WHERE id = $1", [req.params.id]);
    logAudit(req.admin, 'remove_comment', { targetType: 'comment', targetId: r.rows[0].comment_id });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// Remove the reported content AND ban its author in one action
router.post('/reports/:id/remove-and-ban', notSupport, async (req, res, next) => {
  try {
    const banType = req.body.banType === 'perm' ? 'perm' : 'temp';
    if (banType === 'perm' && !ADMIN_ROLES.includes(req.admin.role)) {
      return res.status(403).json({ error: 'Only admins can permanently ban users' });
    }
    const r = await pool.query('SELECT dream_id, comment_id, reported_user_id FROM reports WHERE id = $1', [req.params.id]);
    if (!r.rows[0]) return res.status(404).json({ error: 'Report not found' });
    const { dream_id, comment_id, reported_user_id } = r.rows[0];
    // Take down the content
    if (comment_id) await pool.query('DELETE FROM comments WHERE id = $1', [comment_id]);
    else if (dream_id) await pool.query('UPDATE dreams SET is_public = false WHERE id = $1', [dream_id]);
    // Ban the author
    if (reported_user_id) {
      if (banType === 'perm') {
        await pool.query("UPDATE users SET account_status='perm_banned', ban_reason=$2 WHERE id=$1", [reported_user_id, 'Reported content removed']);
      } else {
        const until = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        await pool.query("UPDATE users SET account_status='temp_banned', banned_until=$2, ban_reason=$3 WHERE id=$1", [reported_user_id, until, 'Reported content removed']);
      }
    }
    await pool.query("UPDATE reports SET status = 'actioned' WHERE id = $1", [req.params.id]);
    logAudit(req.admin, 'remove_and_ban', { targetType: 'user', targetId: reported_user_id, detail: `${banType} ban${comment_id ? ' + removed comment' : dream_id ? ' + removed dream' : ' (no content to remove)'}` });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// ═══════════════════════════════ AUDIT LOG ══════════════════════════════════

router.get('/audit', adminOnly, async (req, res, next) => {
  try {
    const search = (req.query.search || '').trim();
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = 30;
    const offset = (page - 1) * limit;
    const params = [];
    let where = '';
    if (search) {
      params.push(`%${search}%`);
      where = 'WHERE admin_username ILIKE $1 OR action ILIKE $1 OR detail ILIKE $1';
    }
    const { rows } = await pool.query(
      `SELECT id, admin_username, action, target_type, target_id, detail, created_at
       FROM admin_audit_log ${where} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params
    );
    res.json({ entries: rows, page, hasMore: rows.length === limit });
  } catch (err) { next(err); }
});

// ═══════════════════════════════ BROADCAST ══════════════════════════════════

// Send an announcement to every user (fans out into their notifications) — admins only
router.post('/broadcast', adminOnly,
  [body('message').trim().isLength({ min: 1, max: 1000 })],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Message is required (max 1000 chars)' });
    try {
      const { title, message } = req.body;
      const full = title ? `${title}\n${message}` : message;
      const fan = await pool.query(
        `INSERT INTO notifications (user_id, type, message)
         SELECT id, 'announcement', $1 FROM users RETURNING 1`,
        [full]
      );
      const recipients = fan.rowCount;
      const { rows } = await pool.query(
        `INSERT INTO broadcasts (admin_id, title, message, recipients)
         VALUES ($1, $2, $3, $4) RETURNING id, title, message, recipients, created_at`,
        [req.admin.id, (title || '').slice(0, 140), message, recipients]
      );
      // Fire-and-forget push to every registered device
      require('../services/pushService').pushToAll({
        title: title || 'Hallune',
        body: message.slice(0, 178),
        data: { type: 'announcement' },
      }).catch(() => {});
      logAudit(req.admin, 'broadcast', { targetType: 'broadcast', targetId: rows[0].id, detail: `${recipients} recipients — ${message.slice(0, 120)}` });
      res.status(201).json({ broadcast: rows[0] });
    } catch (err) { next(err); }
  }
);

// Recent broadcasts
router.get('/broadcasts', adminOnly, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT b.id, b.title, b.message, b.recipients, b.created_at, a.username AS admin_username
       FROM broadcasts b LEFT JOIN admins a ON a.id = b.admin_id
       ORDER BY b.created_at DESC LIMIT 30`
    );
    res.json({ broadcasts: rows });
  } catch (err) { next(err); }
});

// ═══════════════════════════ STAFF MANAGEMENT ═══════════════════════════════
// Admins create & manage staff (management team = role 'manager').
const staffMgmt = requireRole('superadmin', 'admin');

router.get('/staff', staffMgmt, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, username, email, full_name, role, is_active, last_login_at, created_at FROM admins ORDER BY created_at DESC'
    );
    res.json({ staff: rows });
  } catch (err) { next(err); }
});

router.post('/staff', staffMgmt,
  [
    body('username').trim().isLength({ min: 3, max: 50 }).matches(/^[a-z0-9_]+$/).withMessage('Username: lowercase letters, numbers, underscores only (no spaces)'),
    body('email').isEmail().normalizeEmail().withMessage('Enter a valid email'),
    body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const { username, email, password, fullName } = req.body;
      // Policy: there is exactly ONE superadmin (the owner). Staff created here
      // are either Management-team members or dedicated Customer-Support agents.
      // Admin/superadmin can NEVER be minted through this endpoint.
      const role = req.body.role === 'support' ? 'support' : 'manager';
      const dupe = await pool.query('SELECT id FROM admins WHERE username=$1 OR email=$2', [username.toLowerCase(), email]);
      if (dupe.rows.length) return res.status(409).json({ error: 'Username or email already in use' });
      // A staff email must not belong to a USER account — the login endpoint
      // checks admins first, which would lock that user out of their account.
      const userClash = await pool.query('SELECT id FROM users WHERE email=$1', [email]);
      if (userClash.rows.length) return res.status(409).json({ error: 'That email belongs to an app user account. Use a different email for staff.' });
      const hash = await bcrypt.hash(password, 12);
      const { rows } = await pool.query(
        `INSERT INTO admins (username, email, password_hash, full_name, role)
         VALUES ($1,$2,$3,$4,$5) RETURNING id, username, email, full_name, role, is_active, created_at`,
        [username.toLowerCase(), email, hash, fullName || username, role]
      );
      logAudit(req.admin, 'create_staff', { targetType: 'admin', targetId: rows[0].id, detail: `@${rows[0].username} (${role})` });
      res.status(201).json({ staff: rows[0] });
    } catch (err) { next(err); }
  }
);

router.put('/staff/:id', staffMgmt, async (req, res, next) => {
  try {
    if (req.params.id === req.admin.id) return res.status(400).json({ error: 'You cannot modify your own account here (use Profile)' });
    const updates = {};
    if (typeof req.body.is_active === 'boolean') updates.is_active = req.body.is_active;
    // Role promotion is not allowed — staff are always managers; the single
    // superadmin is fixed. (req.body.role is intentionally ignored.)
    // Credential edits
    if (req.body.username != null) {
      const uname = String(req.body.username).toLowerCase();
      if (!/^[a-z0-9_]{3,50}$/.test(uname)) return res.status(400).json({ error: 'Username: lowercase letters, numbers, underscores only (no spaces)' });
      updates.username = uname;
    }
    if (req.body.email != null) {
      const email = String(req.body.email).toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email' });
      updates.email = email;
    }
    if (req.body.password) {
      if (String(req.body.password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
      updates.password_hash = await bcrypt.hash(req.body.password, 12);
    }
    if (!Object.keys(updates).length) return res.status(400).json({ error: 'Nothing to update' });
    // Uniqueness for username/email against other staff
    if (updates.username || updates.email) {
      const dupe = await pool.query('SELECT id FROM admins WHERE id <> $1 AND (username = $2 OR email = $3)', [req.params.id, updates.username || '', updates.email || '']);
      if (dupe.rows.length) return res.status(409).json({ error: 'Username or email already in use' });
    }
    const fields = Object.keys(updates);
    const setClause = fields.map((f, i) => `${f} = $${i + 1}`).join(', ');
    const { rows } = await pool.query(
      `UPDATE admins SET ${setClause} WHERE id = $${fields.length + 1} RETURNING id, username, email, role, is_active`,
      [...Object.values(updates), req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Staff not found' });
    const changed = Object.keys(updates).map((k) => (k === 'password_hash' ? 'password' : k)).join(', ');
    logAudit(req.admin, 'update_staff', { targetType: 'admin', targetId: req.params.id, detail: `@${rows[0].username}: ${changed}` });
    res.json({ staff: rows[0] });
  } catch (err) { next(err); }
});

router.delete('/staff/:id', requireRole('superadmin'), async (req, res, next) => {
  try {
    if (req.params.id === req.admin.id) return res.status(400).json({ error: 'You cannot delete yourself' });
    const { rowCount } = await pool.query('DELETE FROM admins WHERE id = $1', [req.params.id]);
    if (!rowCount) return res.status(404).json({ error: 'Staff not found' });
    logAudit(req.admin, 'delete_staff', { targetType: 'admin', targetId: req.params.id });
    res.json({ deleted: true });
  } catch (err) { next(err); }
});

// ═══════════════════════════ INTERNAL CHAT (staff) ══════════════════════════
// 1:1 DMs between any two staff members, plus admin→manager task assignment.

router.get('/internal/contacts', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, username, role FROM admins WHERE id <> $1 AND is_active = true ORDER BY role, username',
      [req.admin.id]
    );
    res.json({ contacts: rows });
  } catch (err) { next(err); }
});

router.get('/internal/threads', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT other.id, other.username, other.role,
              last.body AS last_body, last.created_at AS last_at, last.sender_id AS last_sender,
              (SELECT COUNT(*) FROM internal_messages m WHERE m.recipient_id = $1 AND m.sender_id = other.id AND m.read_by_recipient = false) AS unread,
              (SELECT COUNT(*) FROM internal_messages m WHERE m.recipient_id = $1 AND m.sender_id = other.id AND m.kind = 'task' AND m.task_status = 'open') AS open_tasks
       FROM admins other
       JOIN LATERAL (
         SELECT body, created_at, sender_id FROM internal_messages m
         WHERE (m.sender_id = $1 AND m.recipient_id = other.id) OR (m.sender_id = other.id AND m.recipient_id = $1)
         ORDER BY created_at DESC LIMIT 1
       ) last ON true
       WHERE other.id <> $1
       ORDER BY last.created_at DESC`,
      [req.admin.id]
    );
    res.json({ threads: rows });
  } catch (err) { next(err); }
});

router.get('/internal/:otherId', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, sender_id, recipient_id, body, kind, task_status, created_at
       FROM internal_messages
       WHERE (sender_id = $1 AND recipient_id = $2) OR (sender_id = $2 AND recipient_id = $1)
       ORDER BY created_at ASC LIMIT 500`,
      [req.admin.id, req.params.otherId]
    );
    await pool.query(
      'UPDATE internal_messages SET read_by_recipient = true WHERE recipient_id = $1 AND sender_id = $2',
      [req.admin.id, req.params.otherId]
    );
    res.json({ messages: rows, meId: req.admin.id });
  } catch (err) { next(err); }
});

router.post('/internal/:otherId', async (req, res, next) => {
  try {
    const body = (req.body.body || '').trim();
    if (!body) return res.status(400).json({ error: 'Message required' });
    let kind = req.body.kind === 'task' ? 'task' : 'message';
    // Only admins/superadmins can assign tasks.
    if (kind === 'task' && !ADMIN_ROLES.includes(req.admin.role)) kind = 'message';
    const { rows } = await pool.query(
      `INSERT INTO internal_messages (sender_id, recipient_id, body, kind, task_status)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, sender_id, recipient_id, body, kind, task_status, created_at`,
      [req.admin.id, req.params.otherId, body.slice(0, 2000), kind, kind === 'task' ? 'open' : null]
    );
    if (kind === 'task') logAudit(req.admin, 'assign_task', { targetType: 'admin', targetId: req.params.otherId, detail: body.slice(0, 120) });
    emitToAdmin(req.params.otherId, 'internal:new', { from: req.admin.id, message: rows[0] });
    res.status(201).json({ message: rows[0] });
  } catch (err) { next(err); }
});

router.post('/internal/task/:msgId/done', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `UPDATE internal_messages SET task_status = 'done'
       WHERE id = $1 AND recipient_id = $2 AND kind = 'task' RETURNING id, task_status`,
      [req.params.msgId, req.admin.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Task not found' });
    res.json({ task: rows[0] });
  } catch (err) { next(err); }
});

// ═══════════════════════════ TEAM REPORTS ═══════════════════════════════════
// Management raises feature/bug reports to admins.

router.post('/staff-report',
  [body('body').trim().isLength({ min: 3, max: 4000 }), body('type').optional().isIn(['feature', 'bug', 'other'])],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Please describe your report' });
    try {
      const { type = 'feature', title, body: text } = req.body;
      const { rows } = await pool.query(
        `INSERT INTO staff_reports (reporter_admin_id, reporter_username, type, title, body)
         VALUES ($1, $2, $3, $4, $5) RETURNING id, type, title, body, status, created_at`,
        [req.admin.id, req.admin.username, type, (title || '').slice(0, 140), text]
      );
      res.status(201).json({ report: rows[0] });
    } catch (err) { next(err); }
  }
);

router.get('/staff-reports', adminOnly, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, reporter_username, type, title, body, status, created_at
       FROM staff_reports ORDER BY created_at DESC LIMIT 100`
    );
    res.json({ reports: rows });
  } catch (err) { next(err); }
});

router.put('/staff-reports/:id', adminOnly, async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!['open', 'in_progress', 'resolved'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
    const { rows } = await pool.query('UPDATE staff_reports SET status = $1 WHERE id = $2 RETURNING *', [status, req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json({ report: rows[0] });
  } catch (err) { next(err); }
});

// GET /api/admin/services-health — SUPER-ADMIN: live status of every integrated service.
// Real pings for the free/fast ones (DB, Redis, Cloudinary); key-presence for paid APIs
// (so a health check never burns AI/SMS quota).
router.get('/services-health', requireRole('superadmin'), async (req, res, next) => {
  // One quick retry so a transient blip (e.g. a local AV/proxy intercepting a
  // single TLS handshake in dev) doesn't false-alarm a service as DOWN.
  const timed = async (fn) => {
    const t = Date.now();
    for (let attempt = 1; attempt <= 2; attempt++) {
      try { await fn(); return { status: 'up', latencyMs: Date.now() - t }; }
      catch (e) {
        if (attempt === 2) return { status: 'down', latencyMs: Date.now() - t, detail: (e.message || '').slice(0, 90) };
      }
    }
  };
  const cfg = (v) => (process.env[v] ? 'configured' : 'not_configured');
  try {
    const redis = require('../config/redis');
    const cloudinary = require('../config/cloudinary');
    // fcmReady is true only if the service-account key actually decoded AND
    // firebase-admin initialized — a real "push is live" signal, not just env presence.
    const { fcmReady } = require('../config/firebase');
    const [db, rds, cld] = await Promise.all([
      timed(() => pool.query('SELECT 1')),
      timed(() => redis.ping()),
      timed(() => cloudinary.api.ping()),
    ]);
    res.json({
      checkedAt: new Date().toISOString(),
      services: [
        { name: 'Neon Postgres', group: 'Core', ...db },
        { name: 'Upstash Redis', group: 'Core', ...rds },
        { name: 'Cloudinary (media)', group: 'Core', ...cld },
        { name: 'Groq (AI text)', group: 'AI', status: cfg('GROQ_API_KEY') },
        { name: 'Gemini (embeddings)', group: 'AI', status: cfg('GEMINI_API_KEY') },
        { name: 'Stability (image/video)', group: 'AI', status: cfg('STABILITY_API_KEY') },
        { name: 'Resend (email)', group: 'Comms', status: cfg('RESEND_API_KEY') },
        { name: 'Twilio (SMS)', group: 'Comms', status: cfg('TWILIO_ACCOUNT_SID') },
        { name: 'Firebase (push)', group: 'Comms', status: fcmReady ? 'configured' : 'not_configured' },
        { name: 'Sentry (monitoring)', group: 'Ops', status: cfg('SENTRY_DSN') },
      ],
    });
  } catch (err) { next(err); }
});

// GET /api/admin/services-usage — SUPER-ADMIN: quota/usage gauges for the metered
// services (Cloudinary, Neon, Upstash). Cached 15 min; ?refresh=1 forces a re-fetch.
router.get('/services-usage', requireRole('superadmin'), async (req, res, next) => {
  try {
    const { getServicesUsage } = require('../services/usageService');
    const data = await getServicesUsage({ fresh: req.query.refresh === '1' });
    res.json(data);
  } catch (err) { next(err); }
});

// GET /api/admin/wallets?search=&page= — SUPER-ADMIN overview: every user + their coin balance.
router.get('/wallets', requireRole('superadmin'), async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = 30; const offset = (page - 1) * limit;
    const search = (req.query.search || '').trim();
    const params = []; let where = '';
    if (search) { params.push(`%${search}%`); where = 'WHERE u.username ILIKE $1 OR u.email ILIKE $1'; }
    const rows = await pool.query(
      `SELECT u.id, u.username, u.email, COALESCE(w.balance, 0)::int AS balance
       FROM users u LEFT JOIN wallets w ON w.user_id = u.id
       ${where}
       ORDER BY balance DESC, u.username ASC
       LIMIT ${limit} OFFSET ${offset}`,
      params
    );
    const totals = await pool.query('SELECT COALESCE(SUM(balance),0)::int AS total, COUNT(*) FILTER (WHERE balance > 0)::int AS holders FROM wallets');
    res.json({ wallets: rows.rows, hasMore: rows.rows.length === limit, totalCoins: totals.rows[0].total, holders: totals.rows[0].holders });
  } catch (err) { next(err); }
});

// GET /api/admin/users/:userId/wallet — SUPER-ADMIN view of a user's wallet + ledger.
router.get('/users/:userId/wallet', requireRole('superadmin'), async (req, res, next) => {
  try {
    const u = await pool.query('SELECT username FROM users WHERE id = $1', [req.params.userId]);
    if (!u.rows[0]) return res.status(404).json({ error: 'User not found' });
    const { reconcile } = require('../services/coinService');
    const rc = await reconcile(req.params.userId);
    const tx = await pool.query(
      `SELECT id, type, amount, balance_after, reference_id, created_at
       FROM transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [req.params.userId]
    );
    res.json({ username: u.rows[0].username, balance: rc.wallet, reconciled: rc.ok, transactions: tx.rows });
  } catch (err) { next(err); }
});

// POST /api/admin/users/:userId/coins — SUPER-ADMIN add (+) OR remove (−) coins.
// The management role cannot reach this. Authenticated + audited + ledgered.
// This is the ONLY non-purchase way a wallet changes. `amount` is signed; balance can't go below 0.
router.post('/users/:userId/coins', requireRole('superadmin'), async (req, res, next) => {
  try {
    const amount = parseInt(req.body.amount, 10);
    if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 1000000) {
      return res.status(400).json({ error: 'amount must be a non-zero integer (max ±1,000,000)' });
    }
    const u = await pool.query('SELECT username FROM users WHERE id = $1', [req.params.userId]);
    if (!u.rows[0]) return res.status(404).json({ error: 'User not found' });

    const { adjustCoins, CoinError } = require('../services/coinService');
    let result;
    try {
      result = await adjustCoins({
        userId: req.params.userId, amount,
        by: req.admin?.id || req.admin?.adminId, reason: (req.body.reason || '').slice(0, 200),
      });
    } catch (e) {
      if (e instanceof CoinError && e.code === 'INSUFFICIENT') return res.status(400).json({ error: 'Cannot deduct more coins than the user has.' });
      if (e instanceof CoinError) return res.status(400).json({ error: e.message });
      throw e;
    }
    logAudit(req.admin, 'coin_adjust', { targetType: 'user', targetId: req.params.userId, detail: `${amount > 0 ? '+' : ''}${amount} coins → @${u.rows[0].username} (balance ${result.balance})` });
    res.json({ balance: result.balance, adjusted: amount });
  } catch (err) { next(err); }
});

// ═══════════════════════ COIN ECONOMY CONFIG (super-admin) ══════════════════
// Read/update the coin packs, spend prices and the one-time signup bonus. All
// values are server-authoritative — the store and purchase flows read them here.

// GET /api/admin/coin-config — everything the economy page needs
router.get('/coin-config', requireRole('superadmin'), async (req, res, next) => {
  try {
    const [packs, prices] = await Promise.all([
      pool.query(`SELECT id, label, badge, coin_amount, price_cents, original_price_cents, currency,
                         platform, platform_product_id, active, sort_order
                  FROM coin_packs WHERE platform = 'android' ORDER BY sort_order ASC, price_cents ASC`),
      pool.query('SELECT action, cost FROM coin_prices'),
    ]);
    const priceMap = {};
    prices.rows.forEach((r) => { priceMap[r.action] = r.cost; });
    res.json({
      signupBonus: priceMap.signup_bonus || 0,
      spend: {
        image: priceMap.spend_generation_image || 0,
        video: priceMap.spend_generation_video || 0,
        freeDailyImage: priceMap.free_daily_image || 0,
      },
      packs: packs.rows,
    });
  } catch (err) { next(err); }
});

// PUT /api/admin/coin-config/bonus — set the one-time new-user welcome bonus.
// Changing this affects ONLY future signups; already-granted users are untouched
// (the grant is idempotent per user via platform_receipt_id).
router.put('/coin-config/bonus', requireRole('superadmin'), async (req, res, next) => {
  try {
    const amount = parseInt(req.body.amount, 10);
    if (!Number.isInteger(amount) || amount < 0 || amount > 100000) {
      return res.status(400).json({ error: 'Bonus must be an integer between 0 and 100000 (0 disables it).' });
    }
    await pool.query(
      `INSERT INTO coin_prices (action, cost, active) VALUES ('signup_bonus', $1, true)
       ON CONFLICT (action) DO UPDATE SET cost = $1, active = true, updated_at = NOW()`,
      [amount]
    );
    logAudit(req.admin, 'coin_bonus_set', { detail: `new-user bonus = ${amount} coins` });
    res.json({ signupBonus: amount });
  } catch (err) { next(err); }
});

// PUT /api/admin/coin-config/prices — set the spend costs (image/video/free-daily).
router.put('/coin-config/prices', requireRole('superadmin'), async (req, res, next) => {
  try {
    const map = {
      spend_generation_image: req.body.image,
      spend_generation_video: req.body.video,
      free_daily_image: req.body.freeDailyImage,
    };
    const updates = [];
    for (const [action, raw] of Object.entries(map)) {
      if (raw === undefined || raw === null) continue;
      const cost = parseInt(raw, 10);
      if (!Number.isInteger(cost) || cost < 0 || cost > 100000) {
        return res.status(400).json({ error: `Invalid cost for ${action}` });
      }
      updates.push([action, cost]);
    }
    if (!updates.length) return res.status(400).json({ error: 'Nothing to update' });
    for (const [action, cost] of updates) {
      await pool.query(
        `INSERT INTO coin_prices (action, cost, active) VALUES ($1, $2, true)
         ON CONFLICT (action) DO UPDATE SET cost = $2, active = true, updated_at = NOW()`,
        [action, cost]
      );
    }
    logAudit(req.admin, 'coin_prices_set', { detail: updates.map(([a, c]) => `${a}=${c}`).join(', ') });
    res.json({ updated: Object.fromEntries(updates) });
  } catch (err) { next(err); }
});

// PUT /api/admin/coin-packs/:id — edit a pack (coins, price, discount, label, active).
router.put('/coin-packs/:id', requireRole('superadmin'), async (req, res, next) => {
  try {
    const fields = {};
    if (req.body.coin_amount !== undefined) {
      const n = parseInt(req.body.coin_amount, 10);
      if (!Number.isInteger(n) || n <= 0 || n > 10000000) return res.status(400).json({ error: 'coin_amount must be a positive integer' });
      fields.coin_amount = n;
    }
    if (req.body.price_cents !== undefined) {
      const n = parseInt(req.body.price_cents, 10);
      if (!Number.isInteger(n) || n < 100 || n > 100000000) return res.status(400).json({ error: 'price must be at least ₹1' });
      fields.price_cents = n;
    }
    if (req.body.original_price_cents !== undefined) {
      // null / 0 clears the strikethrough
      const raw = req.body.original_price_cents;
      fields.original_price_cents = raw ? Math.max(0, parseInt(raw, 10) || 0) : null;
    }
    if (req.body.label !== undefined) fields.label = String(req.body.label).slice(0, 40) || null;
    if (req.body.badge !== undefined) fields.badge = req.body.badge ? String(req.body.badge).slice(0, 24) : null;
    if (req.body.active !== undefined) fields.active = req.body.active === true || req.body.active === 'true';
    if (req.body.sort_order !== undefined) fields.sort_order = parseInt(req.body.sort_order, 10) || 0;

    const keys = Object.keys(fields);
    if (!keys.length) return res.status(400).json({ error: 'Nothing to update' });
    const set = keys.map((k, i) => `${k} = $${i + 1}`).join(', ');
    const { rows } = await pool.query(
      `UPDATE coin_packs SET ${set} WHERE id = $${keys.length + 1} RETURNING *`,
      [...Object.values(fields), req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Pack not found' });
    logAudit(req.admin, 'coin_pack_update', { detail: `${rows[0].label || rows[0].platform_product_id}: ${rows[0].coin_amount} coins ₹${rows[0].price_cents / 100}` });
    res.json({ pack: rows[0] });
  } catch (err) { next(err); }
});

// POST /api/admin/coin-packs — create a new pack
router.post('/coin-packs', requireRole('superadmin'), async (req, res, next) => {
  try {
    const coins = parseInt(req.body.coin_amount, 10);
    const price = parseInt(req.body.price_cents, 10);
    if (!Number.isInteger(coins) || coins <= 0) return res.status(400).json({ error: 'coin_amount must be a positive integer' });
    if (!Number.isInteger(price) || price < 100) return res.status(400).json({ error: 'price must be at least ₹1' });
    const pid = (req.body.platform_product_id || `coins_${coins}`).toString().slice(0, 60).replace(/[^a-z0-9_]/gi, '_');
    const { rows } = await pool.query(
      `INSERT INTO coin_packs (coin_amount, price_cents, currency, platform, platform_product_id, active, sort_order, label, badge, original_price_cents)
       VALUES ($1,$2,'INR','android',$3,true,$4,$5,$6,$7)
       ON CONFLICT (platform, platform_product_id) DO UPDATE SET
         coin_amount = EXCLUDED.coin_amount, price_cents = EXCLUDED.price_cents, active = true,
         sort_order = EXCLUDED.sort_order, label = EXCLUDED.label, badge = EXCLUDED.badge,
         original_price_cents = EXCLUDED.original_price_cents
       RETURNING *`,
      [coins, price, pid, parseInt(req.body.sort_order, 10) || 99,
       (req.body.label || '').slice(0, 40) || null,
       req.body.badge ? String(req.body.badge).slice(0, 24) : null,
       req.body.original_price_cents ? parseInt(req.body.original_price_cents, 10) : null],
    );
    logAudit(req.admin, 'coin_pack_create', { detail: `${rows[0].coin_amount} coins ₹${rows[0].price_cents / 100}` });
    res.status(201).json({ pack: rows[0] });
  } catch (err) { next(err); }
});

// DELETE /api/admin/coin-packs/:id — deactivate (never hard-delete; past
// transactions reference packs for revenue reporting).
router.delete('/coin-packs/:id', requireRole('superadmin'), async (req, res, next) => {
  try {
    const { rows } = await pool.query('UPDATE coin_packs SET active = false WHERE id = $1 RETURNING label, platform_product_id', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Pack not found' });
    logAudit(req.admin, 'coin_pack_deactivate', { detail: rows[0].label || rows[0].platform_product_id });
    res.json({ deactivated: true });
  } catch (err) { next(err); }
});

// ─── Admin Two-Factor Auth (TOTP — authenticator app, free, no SMS) ─────────
const { authenticator } = require('otplib');
const QRCode = require('qrcode');

// Begin setup: generate a pending secret + return a QR to scan.
router.post('/2fa/setup', async (req, res, next) => {
  try {
    const secret = authenticator.generateSecret();
    await pool.query('UPDATE admins SET totp_secret = $1, totp_enabled = false WHERE id = $2', [secret, req.admin.id]);
    const label = req.admin.email || req.admin.username || 'admin';
    const otpauth = authenticator.keyuri(label, 'Hallune Admin', secret);
    const qr = await QRCode.toDataURL(otpauth);
    res.json({ qr, secret }); // secret shown for manual-entry fallback
  } catch (err) { next(err); }
});

// Confirm a code from the app, then turn 2FA on.
router.post('/2fa/enable', async (req, res, next) => {
  try {
    const code = String(req.body.code || '').replace(/\s/g, '');
    const a = await pool.query('SELECT totp_secret FROM admins WHERE id = $1', [req.admin.id]);
    const secret = a.rows[0]?.totp_secret;
    if (!secret) return res.status(400).json({ error: 'Run setup first.' });
    if (!authenticator.verify({ token: code, secret })) return res.status(400).json({ error: 'Invalid code — try again.' });
    await pool.query('UPDATE admins SET totp_enabled = true WHERE id = $1', [req.admin.id]);
    logAudit(req.admin, '2fa_enabled', {});
    res.json({ enabled: true });
  } catch (err) { next(err); }
});

// Disable (requires a valid current code).
router.post('/2fa/disable', async (req, res, next) => {
  try {
    const code = String(req.body.code || '').replace(/\s/g, '');
    const a = await pool.query('SELECT totp_secret, totp_enabled FROM admins WHERE id = $1', [req.admin.id]);
    if (!a.rows[0]?.totp_enabled) return res.json({ enabled: false });
    if (!authenticator.verify({ token: code, secret: a.rows[0].totp_secret })) return res.status(400).json({ error: 'Invalid code.' });
    await pool.query('UPDATE admins SET totp_enabled = false, totp_secret = NULL WHERE id = $1', [req.admin.id]);
    logAudit(req.admin, '2fa_disabled', {});
    res.json({ enabled: false });
  } catch (err) { next(err); }
});

// ─── Revenue analytics (SUPER-ADMIN only) ───────────────────────────────────
// Revenue is derived from the ledger: purchases joined to the pack price.
router.get('/revenue', requireRole('superadmin'), async (req, res, next) => {
  try {
    const [summary, flows, daily, top] = await Promise.all([
      pool.query(`SELECT COALESCE(SUM(p.price_cents),0)::bigint AS total_cents,
                         COALESCE(SUM(t.amount),0)::int AS coins_sold,
                         COUNT(*)::int AS purchases,
                         COUNT(DISTINCT t.user_id)::int AS buyers,
                         COALESCE(SUM(p.price_cents) FILTER (WHERE t.created_at > NOW() - INTERVAL '7 days'),0)::bigint AS week_cents,
                         COALESCE(SUM(p.price_cents) FILTER (WHERE t.created_at > NOW() - INTERVAL '30 days'),0)::bigint AS month_cents
                  FROM transactions t JOIN coin_packs p ON p.id::text = t.reference_id
                  WHERE t.type = 'purchase'`),
      pool.query(`SELECT
        COALESCE(SUM(CASE WHEN type='spend_generation' THEN -amount ELSE 0 END),0)::int AS coins_spent,
        COALESCE(SUM(CASE WHEN type='refund' THEN amount ELSE 0 END),0)::int AS coins_refunded,
        COALESCE(SUM(CASE WHEN type='admin_adjustment' AND amount>0 THEN amount ELSE 0 END),0)::int AS coins_granted
        FROM transactions`),
      pool.query(`SELECT to_char(date_trunc('day', t.created_at), 'MM-DD') AS day,
                         COALESCE(SUM(p.price_cents),0)::bigint AS cents
                  FROM transactions t JOIN coin_packs p ON p.id::text = t.reference_id
                  WHERE t.type='purchase' AND t.created_at > NOW() - INTERVAL '14 days'
                  GROUP BY 1 ORDER BY 1`),
      pool.query(`SELECT u.username, SUM(t.amount)::int AS coins, SUM(p.price_cents)::bigint AS spent_cents
                  FROM transactions t JOIN coin_packs p ON p.id::text = t.reference_id JOIN users u ON u.id = t.user_id
                  WHERE t.type='purchase' GROUP BY u.username ORDER BY spent_cents DESC LIMIT 8`),
    ]);
    const s = summary.rows[0];
    res.json({
      currency: 'INR',
      totalCents: Number(s.total_cents), weekCents: Number(s.week_cents), monthCents: Number(s.month_cents),
      coinsSold: s.coins_sold, purchases: s.purchases, buyers: s.buyers,
      flows: flows.rows[0],
      daily: daily.rows.map((r) => ({ day: r.day, cents: Number(r.cents) })),
      topBuyers: top.rows.map((r) => ({ username: r.username, coins: r.coins, spentCents: Number(r.spent_cents) })),
    });
  } catch (err) { next(err); }
});

// ─── Daily push campaigns (SUPER-ADMIN only) ────────────────────────────────
const superOnly = requireRole('superadmin');

// Stats header: opted-in audience + totals
router.get('/push/stats', superOnly, async (req, res, next) => {
  try {
    const a = await pool.query("SELECT COUNT(*)::int n FROM users WHERE push_enabled = true AND expo_push_token IS NOT NULL");
    const t = await pool.query("SELECT COUNT(*)::int runs, COALESCE(SUM(success),0)::int delivered FROM push_runs");
    const c = await pool.query("SELECT COUNT(*)::int total, COUNT(*) FILTER (WHERE active)::int active FROM push_campaigns");
    res.json({ audience: a.rows[0].n, runs: t.rows[0].runs, delivered: t.rows[0].delivered, campaigns: c.rows[0] });
  } catch (err) { next(err); }
});

router.get('/push/campaigns', superOnly, async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT * FROM push_campaigns ORDER BY sort_order ASC, created_at ASC');
    res.json({ campaigns: rows });
  } catch (err) { next(err); }
});

router.post('/push/campaigns', superOnly,
  [body('title').trim().isLength({ min: 1, max: 120 }), body('body').trim().isLength({ min: 1, max: 240 })],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const max = await pool.query('SELECT COALESCE(MAX(sort_order),0)+1 AS n FROM push_campaigns');
      const { rows } = await pool.query(
        'INSERT INTO push_campaigns (title, body, deep_link, sort_order) VALUES ($1,$2,$3,$4) RETURNING *',
        [req.body.title.trim(), req.body.body.trim(), (req.body.deep_link || '').trim() || null, max.rows[0].n]
      );
      logAudit(req.admin, 'push_campaign_create', { detail: rows[0].title });
      res.status(201).json({ campaign: rows[0] });
    } catch (err) { next(err); }
  }
);

router.put('/push/campaigns/:id', superOnly, async (req, res, next) => {
  try {
    const fields = {}, allow = ['title', 'body', 'deep_link', 'active', 'sort_order'];
    for (const k of allow) if (req.body[k] !== undefined) fields[k] = req.body[k];
    if (!Object.keys(fields).length) return res.status(400).json({ error: 'Nothing to update' });
    const keys = Object.keys(fields);
    const set = keys.map((k, i) => `${k} = $${i + 1}`).join(', ');
    const { rows } = await pool.query(`UPDATE push_campaigns SET ${set} WHERE id = $${keys.length + 1} RETURNING *`, [...Object.values(fields), req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    res.json({ campaign: rows[0] });
  } catch (err) { next(err); }
});

router.delete('/push/campaigns/:id', superOnly, async (req, res, next) => {
  try {
    await pool.query('DELETE FROM push_campaigns WHERE id = $1', [req.params.id]);
    logAudit(req.admin, 'push_campaign_delete', { targetId: req.params.id });
    res.json({ deleted: true });
  } catch (err) { next(err); }
});

// Send a campaign NOW (manual)
router.post('/push/campaigns/:id/send', superOnly, async (req, res, next) => {
  try {
    const c = await pool.query('SELECT * FROM push_campaigns WHERE id = $1', [req.params.id]);
    if (!c.rows[0]) return res.status(404).json({ error: 'Not found' });
    const { sendCampaign } = require('../services/pushScheduler');
    const result = await sendCampaign(c.rows[0], 'manual', req.admin?.username || 'admin');
    logAudit(req.admin, 'push_campaign_send', { detail: `${c.rows[0].title} → ${result.success}/${result.recipients}` });
    res.json(result);
  } catch (err) { next(err); }
});

router.get('/push/config', superOnly, async (req, res, next) => {
  try { res.json({ config: (await pool.query('SELECT enabled, hour, minute, rotation FROM push_config WHERE id = 1')).rows[0] }); }
  catch (err) { next(err); }
});

router.put('/push/config', superOnly, async (req, res, next) => {
  try {
    const f = {};
    if (typeof req.body.enabled === 'boolean') f.enabled = req.body.enabled;
    if (Number.isInteger(req.body.hour) && req.body.hour >= 0 && req.body.hour <= 23) f.hour = req.body.hour;
    if (Number.isInteger(req.body.minute) && req.body.minute >= 0 && req.body.minute <= 59) f.minute = req.body.minute;
    if (['sequential', 'random'].includes(req.body.rotation)) f.rotation = req.body.rotation;
    if (!Object.keys(f).length) return res.status(400).json({ error: 'Nothing to update' });
    const keys = Object.keys(f);
    const set = keys.map((k, i) => `${k} = $${i + 1}`).join(', ');
    const { rows } = await pool.query(`UPDATE push_config SET ${set} WHERE id = 1 RETURNING enabled, hour, minute, rotation`, [...Object.values(f)]);
    logAudit(req.admin, 'push_schedule_update', { detail: JSON.stringify(f) });
    // The scheduler holds the schedule in memory (it no longer polls the table),
    // so tell it to re-arm now rather than waiting for its next safety refresh.
    require('../services/pushScheduler').reschedule();
    res.json({ config: rows[0] });
  } catch (err) { next(err); }
});

router.get('/push/runs', superOnly, async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT id, title, recipients, success, trigger, sent_by, sent_at FROM push_runs ORDER BY sent_at DESC LIMIT 50');
    res.json({ runs: rows });
  } catch (err) { next(err); }
});

// ═══════════════════════ OVERVIEW — advanced dashboard ══════════════════════
// One-call aggregation for the admin dashboard: totals with vs-previous-30d
// deltas, DAU/WAU, AI usage & health, top dream categories & countries, growth
// + revenue series, recent activity and pending reports. Every sub-query
// degrades gracefully so one missing table never blanks the whole dashboard.
router.get('/overview', adminOnly, async (req, res, next) => {
  const safe = (p, fallback) => p.catch(() => ({ rows: Array.isArray(fallback) ? fallback : [fallback] }));
  try {
    const [
      totals, deltas, dau, series, revSeries, categories, countries,
      ai, aiPrev, recentUsers, recentDreams, pendingReports, reportCount,
      bugs, coins, revenue, ratings,
    ] = await Promise.all([
      safe(pool.query(`SELECT
        (SELECT COUNT(*) FROM users)::int AS total_users,
        (SELECT COUNT(*) FROM dreams)::int AS total_dreams,
        (SELECT COUNT(*) FROM dreams WHERE is_public = true)::int AS public_dreams,
        (SELECT COUNT(*) FROM users WHERE account_status <> 'active')::int AS banned_users,
        (SELECT COUNT(*) FROM users WHERE created_at > NOW() - INTERVAL '30 days')::int AS new_users_30d,
        (SELECT COUNT(*) FROM dreams WHERE created_at > NOW() - INTERVAL '30 days')::int AS dreams_30d`), {}),
      // Previous 30-day window (for the ↑/↓ % chips)
      safe(pool.query(`SELECT
        (SELECT COUNT(*) FROM users  WHERE created_at BETWEEN NOW() - INTERVAL '60 days' AND NOW() - INTERVAL '30 days')::int AS prev_users,
        (SELECT COUNT(*) FROM dreams WHERE created_at BETWEEN NOW() - INTERVAL '60 days' AND NOW() - INTERVAL '30 days')::int AS prev_dreams`), {}),
      // DAU/WAU — distinct users with ANY activity (post, vote, comment, DM)
      safe(pool.query(`SELECT
        (SELECT COUNT(DISTINCT uid) FROM (
          SELECT user_id AS uid FROM dreams   WHERE created_at > NOW() - INTERVAL '24 hours'
          UNION SELECT user_id   FROM votes    WHERE created_at > NOW() - INTERVAL '24 hours'
          UNION SELECT user_id   FROM comments WHERE created_at > NOW() - INTERVAL '24 hours'
          UNION SELECT sender_id FROM messages WHERE created_at > NOW() - INTERVAL '24 hours') a)::int AS dau,
        (SELECT COUNT(DISTINCT uid) FROM (
          SELECT user_id AS uid FROM dreams   WHERE created_at > NOW() - INTERVAL '7 days'
          UNION SELECT user_id   FROM votes    WHERE created_at > NOW() - INTERVAL '7 days'
          UNION SELECT user_id   FROM comments WHERE created_at > NOW() - INTERVAL '7 days'
          UNION SELECT sender_id FROM messages WHERE created_at > NOW() - INTERVAL '7 days') b)::int AS wau`), { dau: 0, wau: 0 }),
      // Growth series: signups + dreams per day, last 30 days (zero-filled)
      safe(pool.query(`WITH days AS (SELECT generate_series(CURRENT_DATE - 29, CURRENT_DATE, '1 day')::date AS day)
        SELECT to_char(d.day, 'MM-DD') AS day,
               (SELECT COUNT(*) FROM users  u WHERE u.created_at::date = d.day)::int AS signups,
               (SELECT COUNT(*) FROM dreams x WHERE x.created_at::date = d.day)::int AS dreams
        FROM days d ORDER BY d.day`), []),
      // Revenue per day, 30d (paise)
      safe(pool.query(`WITH days AS (SELECT generate_series(CURRENT_DATE - 29, CURRENT_DATE, '1 day')::date AS day)
        SELECT to_char(d.day, 'MM-DD') AS day,
               COALESCE((SELECT SUM(p.price_cents) FROM transactions t JOIN coin_packs p ON p.id::text = t.reference_id
                          WHERE t.type='purchase' AND t.created_at::date = d.day), 0)::bigint AS cents
        FROM days d ORDER BY d.day`), []),
      // Top dream categories (themes, 30d)
      safe(pool.query(`SELECT unnest(themes) AS name, COUNT(*)::int AS n
        FROM dreams WHERE created_at > NOW() - INTERVAL '30 days'
        GROUP BY 1 ORDER BY n DESC LIMIT 6`), []),
      // Top countries
      safe(pool.query(`SELECT country AS name, COUNT(*)::int AS n FROM users
        WHERE country IS NOT NULL AND country <> '' GROUP BY country ORDER BY n DESC LIMIT 6`), []),
      // AI usage & health (30d): generations, videos, paid spends, failures (refunds)
      safe(pool.query(`SELECT
        (SELECT COUNT(*) FROM dreams WHERE image_url IS NOT NULL AND created_at > NOW() - INTERVAL '30 days')::int AS generations,
        (SELECT COUNT(*) FROM dreams WHERE video_url IS NOT NULL AND created_at > NOW() - INTERVAL '30 days')::int AS videos,
        (SELECT COUNT(*) FROM transactions WHERE type='spend_generation' AND created_at > NOW() - INTERVAL '30 days')::int AS paid,
        (SELECT COUNT(*) FROM transactions WHERE type='refund' AND created_at > NOW() - INTERVAL '30 days')::int AS failures`), {}),
      safe(pool.query(`SELECT
        (SELECT COUNT(*) FROM dreams WHERE image_url IS NOT NULL AND created_at BETWEEN NOW() - INTERVAL '60 days' AND NOW() - INTERVAL '30 days')::int AS prev_generations`), {}),
      safe(pool.query(`SELECT id, username, full_name, email, avatar_url, account_status, created_at
        FROM users ORDER BY created_at DESC LIMIT 6`), []),
      safe(pool.query(`SELECT d.id, d.title, d.is_public, d.image_url, d.created_at, u.username,
               EXISTS(SELECT 1 FROM reports r WHERE r.dream_id = d.id AND r.status = 'pending') AS reported
        FROM dreams d JOIN users u ON u.id = d.user_id ORDER BY d.created_at DESC LIMIT 6`), []),
      safe(pool.query(`SELECT r.id, r.reason, r.created_at,
               CASE WHEN r.comment_id IS NOT NULL THEN 'comment' ELSE 'dream' END AS kind,
               ru.username AS reported_username
        FROM reports r LEFT JOIN users ru ON ru.id = r.reported_user_id
        WHERE r.status = 'pending' ORDER BY r.created_at DESC LIMIT 6`), []),
      safe(pool.query(`SELECT COUNT(*)::int AS n FROM reports WHERE status = 'pending'`), { n: 0 }),
      safe(pool.query(`SELECT COUNT(*)::int AS n FROM bug_reports WHERE status = 'open'`), { n: 0 }),
      safe(pool.query(`SELECT COALESCE(SUM(balance),0)::bigint AS circulation FROM wallets`), { circulation: 0 }),
      safe(pool.query(`SELECT
        COALESCE(SUM(p.price_cents),0)::bigint AS total_cents,
        COALESCE(SUM(p.price_cents) FILTER (WHERE t.created_at > NOW() - INTERVAL '30 days'),0)::bigint AS month_cents,
        COALESCE(SUM(p.price_cents) FILTER (WHERE t.created_at BETWEEN NOW() - INTERVAL '60 days' AND NOW() - INTERVAL '30 days'),0)::bigint AS prev_month_cents
        FROM transactions t JOIN coin_packs p ON p.id::text = t.reference_id WHERE t.type = 'purchase'`), {}),
      safe(pool.query(`SELECT COUNT(*)::int AS n, COALESCE(AVG(rating),0) AS avg FROM app_ratings`), { n: 0, avg: 0 }),
    ]);

    // DB latency probe (health card)
    const t0 = Date.now();
    await pool.query('SELECT 1');
    const dbMs = Date.now() - t0;

    const pct = (cur, prev) => (prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : (cur > 0 ? 100 : 0));
    const T = totals.rows[0] || {}; const P = deltas.rows[0] || {};
    const A = ai.rows[0] || {}; const AP = aiPrev.rows[0] || {};
    const R = revenue.rows[0] || {};
    const mem = process.memoryUsage();

    res.json({
      totals: {
        users: T.total_users || 0, dreams: T.total_dreams || 0, publicDreams: T.public_dreams || 0,
        banned: T.banned_users || 0, newUsers30d: T.new_users_30d || 0, dreams30d: T.dreams_30d || 0,
        dau: dau.rows[0]?.dau || 0, wau: dau.rows[0]?.wau || 0,
        pendingReports: reportCount.rows[0]?.n || 0, openBugs: bugs.rows[0]?.n || 0,
        coinCirculation: Number(coins.rows[0]?.circulation || 0),
        revenueTotalCents: Number(R.total_cents || 0), revenueMonthCents: Number(R.month_cents || 0),
        ratings: { count: Number(ratings.rows[0]?.n || 0), average: Number(ratings.rows[0]?.avg || 0) },
      },
      deltas: {
        users: pct(T.new_users_30d || 0, P.prev_users || 0),
        dreams: pct(T.dreams_30d || 0, P.prev_dreams || 0),
        revenue: pct(Number(R.month_cents || 0), Number(R.prev_month_cents || 0)),
        ai: pct(A.generations || 0, AP.prev_generations || 0),
      },
      ai: {
        generations: A.generations || 0, videos: A.videos || 0, paid: A.paid || 0, failures: A.failures || 0,
        successRate: (A.generations || 0) + (A.failures || 0) > 0
          ? Math.round(((A.generations || 0) / ((A.generations || 0) + (A.failures || 0))) * 1000) / 10 : 100,
      },
      series: series.rows, revenueSeries: revSeries.rows,
      categories: categories.rows, countries: countries.rows,
      recentUsers: recentUsers.rows, recentDreams: recentDreams.rows, pendingReports: pendingReports.rows,
      system: {
        uptimeSec: Math.round(process.uptime()), memMB: Math.round(mem.rss / 1024 / 1024),
        nodeEnv: process.env.NODE_ENV || 'development', node: process.version, dbLatencyMs: dbMs,
      },
    });
  } catch (err) { next(err); }
});

// ═══════════════════════ DREAMS — content management ════════════════════════
// GET /api/admin/dreams?search=&filter=all|public|private|reported&page=
router.get('/dreams', notSupport, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = 20, offset = (page - 1) * limit;
    const q = (req.query.search || '').trim();
    const filter = req.query.filter || 'all';
    const where = ['1=1'];
    const params = [];
    if (q) { params.push(`%${q}%`); where.push(`(d.title ILIKE $${params.length} OR d.transcript ILIKE $${params.length} OR u.username ILIKE $${params.length})`); }
    if (filter === 'public') where.push('d.is_public = true');
    if (filter === 'private') where.push('d.is_public = false');
    if (filter === 'reported') where.push(`EXISTS(SELECT 1 FROM reports r WHERE r.dream_id = d.id AND r.status = 'pending')`);
    const { rows } = await pool.query(
      `SELECT d.id, d.title, d.transcript, d.image_url, d.video_url, d.is_public, d.is_anonymous,
              d.score, d.comment_count, d.mood, d.created_at, u.username, u.id AS user_id,
              EXISTS(SELECT 1 FROM reports r WHERE r.dream_id = d.id AND r.status = 'pending') AS reported
       FROM dreams d JOIN users u ON u.id = d.user_id
       WHERE ${where.join(' AND ')}
       ORDER BY d.created_at DESC LIMIT ${limit} OFFSET ${offset}`, params);
    res.json({ dreams: rows, page, hasMore: rows.length === limit });
  } catch (err) { next(err); }
});

// PUT /api/admin/dreams/:id/visibility  { isPublic } — force a dream public/private
router.put('/dreams/:id/visibility', notSupport, async (req, res, next) => {
  try {
    const isPublic = req.body.isPublic === true || req.body.isPublic === 'true';
    const { rows } = await pool.query(
      'UPDATE dreams SET is_public = $1 WHERE id = $2 RETURNING id, title, is_public', [isPublic, req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Dream not found' });
    logAudit(req.admin, isPublic ? 'dream_publish' : 'dream_unpublish', { targetType: 'dream', targetId: req.params.id, detail: rows[0].title });
    res.json({ dream: rows[0] });
  } catch (err) { next(err); }
});

// DELETE /api/admin/dreams/:id — hard-remove a dream (moderation).
// purgeDream also removes the polymorphic votes and the Cloudinary media
// (AI images, audio, video) that the row's FK cascades can't reach.
router.delete('/dreams/:id', notSupport, async (req, res, next) => {
  try {
    const dream = await purgeDream(req.params.id);
    if (!dream) return res.status(404).json({ error: 'Dream not found' });
    logAudit(req.admin, 'dream_delete', { targetType: 'dream', targetId: req.params.id, detail: dream.title });
    res.json({ deleted: true });
  } catch (err) { next(err); }
});

// ═══════════════════════ GLOBAL SEARCH (admin topbar) ═══════════════════════
router.get('/search', notSupport, async (req, res, next) => {
  try {
    const q = (req.query.q || '').trim();
    if (q.length < 2) return res.json({ users: [], dreams: [] });
    const like = `%${q}%`;
    const [users, dreams] = await Promise.all([
      pool.query(`SELECT id, username, email, full_name, avatar_url, account_status FROM users
                  WHERE username ILIKE $1 OR email ILIKE $1 OR full_name ILIKE $1 LIMIT 6`, [like]),
      pool.query(`SELECT d.id, d.title, d.is_public, u.username FROM dreams d JOIN users u ON u.id = d.user_id
                  WHERE d.title ILIKE $1 OR d.transcript ILIKE $1 ORDER BY d.created_at DESC LIMIT 6`, [like]),
    ]);
    res.json({ users: users.rows, dreams: dreams.rows });
  } catch (err) { next(err); }
});

// ═══════════════════════ KNOWLEDGE BASE (support bot) ═══════════════════════
// The assistant answers ONLY from these articles, so editing them here changes
// what it says instantly — no deploy, no app-store release. Any content edit
// clears the embedding; a re-embed runs immediately so search stays correct.

const { embedText, toVectorLiteral, hasKey } = require('../services/embeddingService');

const kbEmbedText = (a) => [
  a.title, ...(a.question_variants || []), a.answer, ...(a.keywords || []),
].filter(Boolean).join('. ').slice(0, 8000);

// Re-embed one article. Best-effort: a failed embed leaves embedding NULL, and
// retrieval degrades to keyword search rather than breaking.
async function reembed(id) {
  if (!hasKey()) return false;
  const { rows } = await pool.query(
    'SELECT title, question_variants, answer, keywords FROM kb_articles WHERE id = $1', [id]
  );
  if (!rows[0]) return false;
  const vec = await embedText(kbEmbedText(rows[0]));
  if (!vec) return false;
  await pool.query('UPDATE kb_articles SET embedding = $1::vector WHERE id = $2', [toVectorLiteral(vec), id]);
  return true;
}

// List — readable by every admin role (support agents see the gaps they hit).
router.get('/kb', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, slug, category, title, question_variants, answer, keywords,
              action_label, action_route, priority, is_active,
              (embedding IS NOT NULL) AS embedded, updated_at
         FROM kb_articles ORDER BY is_active DESC, category ASC, priority DESC, title ASC`
    );
    res.json({ articles: rows });
  } catch (err) { next(err); }
});

// Content gaps — the ranked "write these next" list, straight from real questions
// the assistant could not answer. This is the loop that makes the bot smarter.
router.get('/kb/gaps', async (req, res, next) => {
  try {
    const days = Math.min(parseInt(req.query.days, 10) || 30, 365);
    const [gaps, stats, coverage] = await Promise.all([
      pool.query(
        `SELECT question, reason, top_score, top_slug, COUNT(*)::int AS times,
                MAX(created_at) AS last_asked
           FROM kb_queries
          WHERE answered = false AND created_at > NOW() - ($1 || ' days')::interval
          GROUP BY question, reason, top_score, top_slug
          ORDER BY times DESC, last_asked DESC
          LIMIT 100`, [days]),
      pool.query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE answered)::int AS answered,
                COUNT(*) FILTER (WHERE NOT answered)::int AS unanswered
           FROM kb_queries WHERE created_at > NOW() - ($1 || ' days')::interval`, [days]),
      pool.query(
        `SELECT top_slug AS slug, COUNT(*)::int AS times
           FROM kb_queries
          WHERE answered = true AND top_slug IS NOT NULL
            AND created_at > NOW() - ($1 || ' days')::interval
          GROUP BY top_slug ORDER BY times DESC LIMIT 15`, [days]),
    ]);
    const s = stats.rows[0] || { total: 0, answered: 0, unanswered: 0 };
    res.json({
      days,
      stats: { ...s, resolutionRate: s.total ? Math.round((s.answered / s.total) * 100) : null },
      gaps: gaps.rows,
      topArticles: coverage.rows,
    });
  } catch (err) { next(err); }
});

// Create / update / retire — content changes, so superadmin + admin only.
router.post('/kb', adminOnly, async (req, res, next) => {
  try {
    const { slug, category, title, answer } = req.body;
    if (!slug || !category || !title || !answer) {
      return res.status(400).json({ error: 'slug, category, title and answer are required' });
    }
    const { rows } = await pool.query(
      `INSERT INTO kb_articles (slug, category, title, question_variants, answer, keywords,
                                action_label, action_route, priority, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'admin') RETURNING id, slug`,
      [String(slug).trim().toLowerCase(), category, title,
       req.body.question_variants || [], answer, req.body.keywords || [],
       req.body.action_label || null, req.body.action_route || null, req.body.priority || 0]
    );
    const embedded = await reembed(rows[0].id);
    logAudit(req.admin, 'kb.create', { targetType: 'kb_article', targetId: rows[0].id, detail: rows[0].slug });
    res.status(201).json({ id: rows[0].id, embedded });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'That slug already exists' });
    next(err);
  }
});

router.put('/kb/:id', adminOnly, async (req, res, next) => {
  try {
    const before = await pool.query('SELECT title, answer, question_variants, keywords FROM kb_articles WHERE id = $1', [req.params.id]);
    if (!before.rows[0]) return res.status(404).json({ error: 'Article not found' });

    const { rows } = await pool.query(
      `UPDATE kb_articles SET
         category = COALESCE($2, category),
         title = COALESCE($3, title),
         question_variants = COALESCE($4, question_variants),
         answer = COALESCE($5, answer),
         keywords = COALESCE($6, keywords),
         action_label = $7, action_route = $8,
         priority = COALESCE($9, priority),
         is_active = COALESCE($10, is_active),
         updated_at = NOW()
       WHERE id = $1
       RETURNING id, slug, title, answer, question_variants, keywords`,
      [req.params.id, req.body.category ?? null, req.body.title ?? null,
       req.body.question_variants ?? null, req.body.answer ?? null, req.body.keywords ?? null,
       req.body.action_label ?? null, req.body.action_route ?? null,
       req.body.priority ?? null, req.body.is_active ?? null]
    );

    // Only re-embed when retrievable content actually changed — embedding calls
    // cost money and a priority tweak shouldn't trigger one.
    const b = before.rows[0], a = rows[0];
    const changed = b.title !== a.title || b.answer !== a.answer
      || JSON.stringify(b.question_variants) !== JSON.stringify(a.question_variants)
      || JSON.stringify(b.keywords) !== JSON.stringify(a.keywords);
    let embedded = null;
    if (changed) {
      await pool.query('UPDATE kb_articles SET embedding = NULL WHERE id = $1', [req.params.id]);
      embedded = await reembed(req.params.id);
    }
    logAudit(req.admin, 'kb.update', { targetType: 'kb_article', targetId: req.params.id, detail: `${a.slug}${changed ? ' (re-embedded)' : ''}` });
    res.json({ ok: true, reembedded: changed, embedded });
  } catch (err) { next(err); }
});

// Retire rather than destroy — keeps analytics history intact.
router.delete('/kb/:id', adminOnly, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      'UPDATE kb_articles SET is_active = false, updated_at = NOW() WHERE id = $1 RETURNING slug', [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Article not found' });
    logAudit(req.admin, 'kb.retire', { targetType: 'kb_article', targetId: req.params.id, detail: rows[0].slug });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

module.exports = router;
