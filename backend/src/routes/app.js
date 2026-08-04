// User-facing endpoints that feed the admin panel: app ratings, bug reports,
// and the user side of the support chat.
const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const isDevDB = !process.env.DATABASE_URL || process.env.DATABASE_URL.includes('[password]') || process.env.DATABASE_URL.includes('[project]');
const pool = isDevDB ? require('../config/devDatabase') : require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const { emitToStaff } = require('../socket');
const logger = require('../config/logger');
const { supportAskLimiter } = require('../middleware/rateLimiter');
const { getOpenSessionId, getCurrentSessionId, touchSession } = require('../services/supportSessions');

// Submit an app rating
router.post('/rating', authenticateToken,
  [body('rating').isInt({ min: 1, max: 5 })],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Rating must be 1-5' });
    try {
      const { rating, comment } = req.body;
      await pool.query(
        'INSERT INTO app_ratings (user_id, rating, comment) VALUES ($1, $2, $3)',
        [req.user.id, rating, (comment || '').slice(0, 1000)]
      );
      res.status(201).json({ ok: true });
    } catch (err) { next(err); }
  }
);

// Report a bug
router.post('/bug-report', authenticateToken,
  [body('description').trim().isLength({ min: 5, max: 4000 })],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Please describe the bug (min 5 chars)' });
    try {
      const { title, description, email, device } = req.body;
      await pool.query(
        'INSERT INTO bug_reports (user_id, title, description, email, device) VALUES ($1, $2, $3, $4, $5)',
        [req.user.id, (title || '').slice(0, 140), description, (email || '').slice(0, 200) || null, (device || '').slice(0, 120) || null]
      );
      res.status(201).json({ ok: true });
    } catch (err) { next(err); }
  }
);

// ── Assistant (Tier 1) ──────────────────────────────────────────────────────
// Suggested topics. Served by the API so web + Android always show the same
// list and it can change without an app-store release. Each chip is just a
// natural question routed through the same /ask path as free text.
const SUPPORT_TOPICS = [
  { id: 'coins',    chip: '🪙 Coins & payments',    question: 'how do coins work and what do they cost' },
  { id: 'payment',  chip: '💳 Payment problem',     question: 'i paid but my coins never arrived' },
  { id: 'ai',       chip: '🎨 AI images & videos',  question: 'how much do AI images and videos cost' },
  { id: 'matching', chip: '✨ Dream matching',      question: 'how does dream matching work' },
  { id: 'map',      chip: '🌍 Dream Map',           question: 'how does the Dream Map work and can I hide my location' },
  { id: 'privacy',  chip: '🔒 Privacy & anonymity', question: 'who can see my dreams and can I post anonymously' },
  { id: 'messages', chip: '💬 Messages & requests', question: 'who can message me and how do I block someone' },
  { id: 'account',  chip: '👤 Account & login',     question: 'i forgot my password and cannot log in' },
  { id: 'delete',   chip: '🗑 Delete account',       question: 'how do i delete my account' },
  { id: 'notifs',   chip: '🔔 Notifications',       question: 'i am not getting notifications' },
];

router.get('/support/topics', authenticateToken, (req, res) => {
  res.json({ topics: SUPPORT_TOPICS });
});

// Ask the assistant WITHOUT opening a human ticket. `answered:false` means the
// client should offer to hand off to the team.
router.post('/support/ask', authenticateToken, supportAskLimiter, async (req, res, next) => {
  try {
    const question = (req.body.question || '').trim();
    if (!question) return res.status(400).json({ error: 'Question required' });
    const { answerQuestion } = require('../services/supportBotService');
    const ans = await answerQuestion(question.slice(0, 2000));

    // Log every question — answered or not. Unanswered ones become the ranked
    // "write these articles next" list in the admin panel. Fire-and-forget:
    // analytics must never slow down or break an answer.
    pool.query(
      `INSERT INTO kb_queries (user_id, question, answered, reason, top_score, top_slug)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [req.user.id, question.slice(0, 500), ans.answered, ans.reason,
       ans.topScore, ans.articles?.[0]?.slug || null]
    ).catch(() => {});

    res.json({
      answered: ans.answered,
      text: ans.text,
      action: ans.action,
      reason: ans.reason,
      sources: ans.articles.map((a) => a.slug), // for Phase 5 analytics / debugging
    });
  } catch (err) {
    // Never 500 the assistant — degrade to "let a human help".
    logger.warn('Support ask failed', { error: err.message });
    res.json({ answered: false, text: null, action: null, reason: 'error', sources: [] });
  }
});

// User support chat — messages of the CURRENT open conversation only. If the
// last chat was ended (or there never was one) this is empty → the user opens on
// a fresh assistant chat, and a new session starts when they message the team.
router.get('/support', authenticateToken, async (req, res, next) => {
  try {
    const sid = await getCurrentSessionId(req.user.id);
    if (!sid) return res.json({ messages: [], sessionOpen: false });
    const { rows } = await pool.query(
      'SELECT id, sender, body, created_at FROM support_messages WHERE session_id = $1 ORDER BY created_at ASC LIMIT 500',
      [sid]
    );
    // Anything not written by the user themselves (staff OR the assistant) counts as read.
    await pool.query("UPDATE support_messages SET read_by_user = true WHERE session_id = $1 AND sender <> 'user'", [sid]);
    res.json({ messages: rows, sessionOpen: true });
  } catch (err) { next(err); }
});

// Previous conversations — closed sessions, newest first, with a short preview.
router.get('/support/sessions', authenticateToken, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT s.id, s.started_at, s.ended_at,
              (SELECT body FROM support_messages m WHERE m.session_id = s.id AND m.sender = 'user' ORDER BY created_at ASC LIMIT 1) AS first_message,
              (SELECT COUNT(*) FROM support_messages m WHERE m.session_id = s.id) AS message_count
         FROM support_sessions s
        WHERE s.user_id = $1 AND s.status = 'closed'
        ORDER BY s.ended_at DESC NULLS LAST, s.started_at DESC
        LIMIT 50`,
      [req.user.id]
    );
    res.json({ sessions: rows });
  } catch (err) { next(err); }
});

// Read one past conversation (must be the caller's own).
router.get('/support/sessions/:id', authenticateToken, async (req, res, next) => {
  try {
    const own = await pool.query('SELECT id FROM support_sessions WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    if (!own.rows[0]) return res.status(404).json({ error: 'Conversation not found' });
    const { rows } = await pool.query(
      'SELECT id, sender, body, created_at FROM support_messages WHERE session_id = $1 ORDER BY created_at ASC LIMIT 500',
      [req.params.id]
    );
    res.json({ messages: rows });
  } catch (err) { next(err); }
});

// User support chat — send a message to support
router.post('/support', authenticateToken, async (req, res, next) => {
  try {
    const text = (req.body.body || '').trim();
    if (!text) return res.status(400).json({ error: 'Message required' });
    // Land the message in the user's live session (opening a fresh one if their
    // last chat was ended) — this is what makes a re-opened chat start clean.
    const sid = await getOpenSessionId(req.user.id);
    const { rows } = await pool.query(
      `INSERT INTO support_messages (user_id, session_id, sender, body) VALUES ($1, $2, 'user', $3)
       RETURNING id, sender, body, created_at`,
      [req.user.id, sid, text.slice(0, 2000)]
    );
    touchSession(sid);
    // Notify staff consoles in real time — includes the username so the admin
    // popup can say who's asking (agents keep full visibility even when the
    // assistant answers, so nothing silently disappears).
    const uname = req.user.username || null;
    emitToStaff('support:new', { userId: req.user.id, username: uname, message: rows[0] });

    // Email the team on a NEW support conversation (throttled per user via Redis
    // so a normal back-and-forth doesn't flood the inbox). Best-effort, non-blocking.
    (async () => {
      try {
        const redis = require('../config/redis');
        const flag = `support:emailed:${req.user.id}`;
        if (await redis.get(flag).catch(() => null)) return;
        const { sendMail } = require('../services/emailService');
        const inbox = process.env.SUPPORT_INBOX || 'support@pravshi.com';
        const who = uname ? `@${uname}` : 'A user';
        const safe = text.slice(0, 800).replace(/</g, '&lt;');
        const result = await sendMail(
          inbox,
          `🎧 New Hallune support request from ${who}`,
          `<div style="font-family:system-ui,sans-serif;color:#1a1630"><p><b>${who}</b> started a support conversation:</p><blockquote style="border-left:3px solid #7c3aed;margin:0;padding:8px 14px;background:#f6f4fc;color:#333">${safe}</blockquote><p style="color:#666;font-size:13px">Open the admin support inbox to reply. (Automated alert — you'll get one per new conversation.)</p></div>`,
          `${who} started a support conversation:\n\n${text.slice(0, 800)}\n\nOpen the admin support inbox to reply.`
        );
        // Only start the 30-min quiet window once an email ACTUALLY went out — a
        // failed send must stay retryable, not silently mute alerts for 30 min.
        if (result?.sent) {
          await redis.set(flag, '1', { ex: 1800 }).catch(() => {});
          logger.info('Support alert emailed', { inbox, userId: req.user.id });
        } else {
          logger.warn('Support alert NOT sent', { inbox, reason: result?.reason || 'not-configured' });
        }
      } catch (e) { logger.warn('Support alert email failed', { error: e.message }); }
    })();

    // This endpoint is the HUMAN thread. Once someone asks for the team, the
    // assistant stays out of the conversation — it does not reply here, so the
    // thread stays a clean record between the user and a real agent. (Tier-1
    // answering lives at /support/ask and is intentionally ephemeral.)
    // We still classify the message so the agent inbox can prioritise it.
    try {
      const { triageQuestion } = require('../services/supportBotService');
      const t = await triageQuestion(text);
      await pool.query(
        `UPDATE support_messages
            SET bot_reason = $1, bot_priority = $2, bot_sources = $3, bot_top_score = $4
          WHERE id = $5`,
        [t.reason, t.priority, t.sources, t.topScore, rows[0].id]
      );
      emitToStaff('support:triage', {
        userId: req.user.id, messageId: rows[0].id,
        reason: t.reason, label: t.label, priority: t.priority,
      });
    } catch (e) {
      // Never break the user's message — it's saved and a human will pick it up.
      // But DO log: silently untriaged tickets just look like quiet ones.
      logger.warn('Support triage failed', { error: e.message, userId: req.user.id });
    }

    res.status(201).json({ message: rows[0] });
  } catch (err) { next(err); }
});

module.exports = router;
