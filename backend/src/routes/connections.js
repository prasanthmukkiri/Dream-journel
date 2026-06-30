const express = require('express');
const router = express.Router();
const { param, body, validationResult } = require('express-validator');
const pool = require('../config/database');
const { authenticateToken } = require('../middleware/auth');

// GET /api/connections — viewer's connections (pending + accepted), other side resolved
router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT c.id, c.score, c.status, c.created_at,
              (CASE WHEN c.user_a = $1 THEN c.a_accepted ELSE c.b_accepted END) AS my_accepted,
              (CASE WHEN c.user_a = $1 THEN c.b_accepted ELSE c.a_accepted END) AS their_accepted,
              u.id AS other_id, u.username AS other_username, u.avatar_url AS other_avatar,
              (CASE WHEN c.user_a = $1 THEN c.dream_b ELSE c.dream_a END) AS other_dream_id
       FROM connections c
       JOIN users u ON u.id = (CASE WHEN c.user_a = $1 THEN c.user_b ELSE c.user_a END)
       WHERE (c.user_a = $1 OR c.user_b = $1) AND c.status <> 'declined'
       ORDER BY c.created_at DESC`,
      [req.user.id]
    );
    res.json({ connections: rows });
  } catch (err) { next(err); }
});

// POST /api/connections/:id/respond  { accept: bool }
router.post(
  '/:id/respond',
  authenticateToken,
  [param('id').isUUID(), body('accept').isBoolean()],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid response' });
    try {
      const accept = req.body.accept === true || req.body.accept === 'true';
      const { rows } = await pool.query('SELECT * FROM connections WHERE id = $1', [req.params.id]);
      const c = rows[0];
      if (!c) return res.status(404).json({ error: 'Connection not found' });
      if (c.user_a !== req.user.id && c.user_b !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
      if (c.status === 'declined') return res.status(409).json({ error: 'Connection already declined' });

      const isA = c.user_a === req.user.id;

      if (!accept) {
        await pool.query('UPDATE connections SET status = $1, responded_at = NOW() WHERE id = $2', ['declined', c.id]);
        return res.json({ status: 'declined' });
      }

      const col = isA ? 'a_accepted' : 'b_accepted';
      const otherAccepted = isA ? c.b_accepted : c.a_accepted;
      const nowAccepted = otherAccepted === true; // both sides accepted after this update
      const newStatus = nowAccepted ? 'accepted' : 'pending';

      await pool.query(
        `UPDATE connections SET ${col} = true, status = $1, responded_at = NOW() WHERE id = $2`,
        [newStatus, c.id]
      );

      if (nowAccepted) {
        // Notify both — chat is now unlocked
        await pool.query(
          `INSERT INTO notifications (user_id, actor_id, type, message) VALUES
             ($1, $2, 'match_accepted', 'You are now connected — your dream chat is open'),
             ($2, $1, 'match_accepted', 'You are now connected — your dream chat is open')`,
          [c.user_a, c.user_b]
        );
      }

      res.json({ status: newStatus });
    } catch (err) { next(err); }
  }
);

module.exports = router;
