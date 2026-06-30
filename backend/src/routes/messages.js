const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const pool = require('../config/database');
const redis = require('../config/redis');
const { authenticateToken } = require('../middleware/auth');
const { emitToUser } = require('../socket');
const { pushToUser } = require('../services/pushService');

// GET /api/messages/conversations — list all conversations for current user
router.get('/conversations', authenticateToken, async (req, res, next) => {
  try {
    const cached = await redis.get(`convs:${req.user.id}`).catch(() => null);
    if (cached) return res.json(typeof cached === 'string' ? JSON.parse(cached) : cached);

    const result = await pool.query(
      `SELECT DISTINCT ON (LEAST(m.sender_id, m.receiver_id), GREATEST(m.sender_id, m.receiver_id))
         m.id, m.content, m.created_at,
         u.id AS other_id, u.username AS other_username, u.avatar_url AS other_avatar
       FROM messages m
       JOIN users u ON u.id = CASE WHEN m.sender_id = $1 THEN m.receiver_id ELSE m.sender_id END
       WHERE m.sender_id = $1 OR m.receiver_id = $1
       ORDER BY LEAST(m.sender_id, m.receiver_id), GREATEST(m.sender_id, m.receiver_id), m.created_at DESC`,
      [req.user.id]
    );

    const data = { conversations: result.rows };
    await redis.set(`convs:${req.user.id}`, JSON.stringify(data), { ex: 30 }).catch(() => {});
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// GET /api/messages/:userId — get messages between current user and another
router.get('/:userId', authenticateToken, async (req, res, next) => {
  try {
    const { userId } = req.params;
    const result = await pool.query(
      `SELECT m.id, m.content, m.created_at,
         m.sender_id = $1 AS is_mine
       FROM messages m
       WHERE (m.sender_id = $1 AND m.receiver_id = $2)
          OR (m.sender_id = $2 AND m.receiver_id = $1)
       ORDER BY m.created_at ASC
       LIMIT 100`,
      [req.user.id, userId]
    );
    res.json({ messages: result.rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/messages/:userId — send a message
router.post(
  '/:userId',
  authenticateToken,
  [body('content').trim().isLength({ min: 1, max: 1000 }).withMessage('Message required')],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

    try {
      const { userId } = req.params;
      const { content } = req.body;

      // Chat is unlocked only between mutually-accepted connections.
      // Fails open if the connections table isn't migrated yet (don't break chat).
      try {
        const c = await pool.query(
          `SELECT 1 FROM connections
           WHERE status = 'accepted'
             AND ((user_a = $1 AND user_b = $2) OR (user_a = $2 AND user_b = $1))
           LIMIT 1`,
          [req.user.id, userId]
        );
        if (c.rows.length === 0) {
          return res.status(403).json({ error: 'You can only message dreamers you have connected with.' });
        }
      } catch (_) { /* connections table not ready — allow */ }

      const result = await pool.query(
        `INSERT INTO messages (id, sender_id, receiver_id, content)
         VALUES (gen_random_uuid(), $1, $2, $3)
         RETURNING id, content, created_at`,
        [req.user.id, userId, content]
      );

      // Invalidate conversation cache
      await redis.del(`convs:${req.user.id}`).catch(() => {});
      await redis.del(`convs:${userId}`).catch(() => {});

      const msg = result.rows[0];
      // Real-time push to the recipient's open chat
      emitToUser(userId, 'dm:new', { id: msg.id, content: msg.content, created_at: msg.created_at, sender_id: req.user.id });
      // Notify via push when their app is closed
      pushToUser(userId, { title: 'New message', body: content.slice(0, 120), data: { type: 'dm', from: req.user.id } }).catch(() => {});

      res.json({ message: msg });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
