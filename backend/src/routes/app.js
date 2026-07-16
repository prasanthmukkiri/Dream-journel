// User-facing endpoints that feed the admin panel: app ratings, bug reports,
// and the user side of the support chat.
const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const isDevDB = !process.env.DATABASE_URL || process.env.DATABASE_URL.includes('[password]') || process.env.DATABASE_URL.includes('[project]');
const pool = isDevDB ? require('../config/devDatabase') : require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const { emitToStaff } = require('../socket');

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

// User support chat — list own messages
router.get('/support', authenticateToken, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, sender, body, created_at FROM support_messages WHERE user_id = $1 ORDER BY created_at ASC LIMIT 500',
      [req.user.id]
    );
    await pool.query('UPDATE support_messages SET read_by_user = true WHERE user_id = $1 AND sender = $2', [req.user.id, 'admin']);
    res.json({ messages: rows });
  } catch (err) { next(err); }
});

// User support chat — send a message to support
router.post('/support', authenticateToken, async (req, res, next) => {
  try {
    const text = (req.body.body || '').trim();
    if (!text) return res.status(400).json({ error: 'Message required' });
    const { rows } = await pool.query(
      `INSERT INTO support_messages (user_id, sender, body) VALUES ($1, 'user', $2)
       RETURNING id, sender, body, created_at`,
      [req.user.id, text.slice(0, 2000)]
    );
    // Notify staff consoles in real time
    emitToStaff('support:new', { userId: req.user.id, message: rows[0] });
    res.status(201).json({ message: rows[0] });
  } catch (err) { next(err); }
});

module.exports = router;
