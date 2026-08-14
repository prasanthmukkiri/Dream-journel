const express = require('express');
const router = express.Router();
const pool = require('../config/database');
const { authenticateToken } = require('../middleware/auth');

// POST /api/notifications/push-token — register this device's Expo push token
router.post('/push-token', authenticateToken, async (req, res, next) => {
  try {
    const { token } = req.body;
    if (!token || typeof token !== 'string') return res.status(400).json({ error: 'token required' });
    await pool.query('UPDATE users SET expo_push_token = $1 WHERE id = $2', [token.slice(0, 255), req.user.id]);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// DELETE /api/notifications/push-token — unregister (e.g. on logout)
router.delete('/push-token', authenticateToken, async (req, res, next) => {
  try {
    await pool.query('UPDATE users SET expo_push_token = NULL WHERE id = $1', [req.user.id]);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// GET /api/notifications — latest 40 for the logged-in user
router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      // Actor is blanked in two cases: upvotes are anonymous (never expose who
      // liked), and any notification about an anonymous dream — naming the
      // author there would undo the anonymity they chose. The second guard is
      // applied on read as well as on write so rows created before it stay safe.
      `SELECT n.id, n.user_id, n.type, n.dream_id, n.message, n.read, n.created_at,
              CASE WHEN n.type = 'like' OR d.is_anonymous THEN NULL ELSE n.actor_id END   AS actor_id,
              CASE WHEN n.type = 'like' OR d.is_anonymous THEN NULL ELSE u.username END   AS actor_username,
              CASE WHEN n.type = 'like' OR d.is_anonymous THEN NULL ELSE u.avatar_url END AS actor_avatar,
              d.image_url AS dream_image, d.title AS dream_title
       FROM notifications n
       LEFT JOIN users u ON n.actor_id = u.id
       LEFT JOIN dreams d ON n.dream_id = d.id
       WHERE n.user_id = $1
       ORDER BY n.created_at DESC
       LIMIT 40`,
      [req.user.id]
    );
    res.json({ notifications: rows });
  } catch (err) { next(err); }
});

// GET /api/notifications/unread-count
router.get('/unread-count', authenticateToken, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      'SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND read = false',
      [req.user.id]
    );
    res.json({ count: parseInt(rows[0].count) });
  } catch (err) { next(err); }
});

// PUT /api/notifications/read-all — mark all as read
router.put('/read-all', authenticateToken, async (req, res, next) => {
  try {
    await pool.query(
      'UPDATE notifications SET read = true WHERE user_id = $1 AND read = false',
      [req.user.id]
    );
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// GET /api/notifications/follow-status/:username — am I following this user?
router.get('/follow-status/:username', authenticateToken, async (req, res, next) => {
  try {
    const t = await pool.query('SELECT id FROM users WHERE username = $1', [req.params.username]);
    if (t.rows.length === 0) return res.status(404).json({ error: 'User not found' });
    const targetId = t.rows[0].id;
    const f = await pool.query(
      'SELECT 1 FROM follows WHERE follower_id = $1 AND following_id = $2',
      [req.user.id, targetId]
    );
    res.json({ following: f.rows.length > 0, userId: targetId });
  } catch (err) { next(err); }
});

// POST /api/notifications/follow/:userId — follow a user
router.post('/follow/:userId', authenticateToken, async (req, res, next) => {
  try {
    const followerId = req.user.id;
    const followingId = req.params.userId;

    if (followerId === followingId) return res.status(400).json({ error: 'Cannot follow yourself' });

    const existing = await pool.query(
      'SELECT 1 FROM follows WHERE follower_id = $1 AND following_id = $2',
      [followerId, followingId]
    );

    if (existing.rows.length > 0) {
      // Unfollow
      await pool.query('DELETE FROM follows WHERE follower_id = $1 AND following_id = $2', [followerId, followingId]);
      return res.json({ following: false });
    }

    // Follow
    await pool.query(
      'INSERT INTO follows (follower_id, following_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [followerId, followingId]
    );

    // Notify the followed user
    const actor = await pool.query('SELECT username FROM users WHERE id = $1', [followerId]);
    const actorName = actor.rows[0]?.username;
    await pool.query(
      `INSERT INTO notifications (user_id, actor_id, type, message)
       VALUES ($1, $2, 'follow', $3)`,
      [followingId, followerId, `@${actorName} started following you`]
    );
    require('../services/pushService').pushToUser(followingId, {
      title: 'New follower',
      body: `@${actorName} started following you`,
      data: { type: 'follow' },
    }).catch(() => {});

    res.json({ following: true });
  } catch (err) { next(err); }
});

module.exports = router;
