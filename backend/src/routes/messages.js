const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const pool = require('../config/database');
const redis = require('../config/redis');
const { authenticateToken } = require('../middleware/auth');
const { emitToUser } = require('../socket');
const { pushToUser } = require('../services/pushService');
const { getBlockedIds } = require('../services/moderation');
const { buildEvidence, MAX_MESSAGES } = require('../utils/reportEvidence');

const REQUEST_LIMIT_PER_HOUR = 15; // cap on new DM requests to strangers (anti-spam)

// Kept in step with the pickers in mobile ChatScreen and web Chat. `child_safety`
// exists so those reports can be triaged first, and so the published child
// safety standards describe something the app actually does.
const REPORT_CATEGORIES = ['harassment', 'spam', 'sexual', 'child_safety', 'violence', 'other'];

// Canonical pair ordering + which side of the row is "mine" / "theirs".
const pair = (me, other) => (me < other
  ? { lo: me, hi: other, mine: 'lo', theirs: 'hi' }
  : { lo: other, hi: me, mine: 'hi', theirs: 'lo' });

// GET /api/messages/conversations — accepted threads (+ my sent requests), minus
// blocked users and my hidden/deleted ones. Includes unread, "You:" flag, mute,
// online, and respects my per-user cleared_at.
router.get('/conversations', authenticateToken, async (req, res, next) => {
  try {
    const { isOnline } = require('../socket');
    const blocked = await getBlockedIds(req.user.id, pool);
    const result = await pool.query(
      `SELECT u.id AS other_id, u.username AS other_username, u.avatar_url AS other_avatar,
              t.accepted,
              lm.content, lm.created_at, (lm.sender_id = $1) AS last_mine,
              (CASE WHEN t.user_lo = $1 THEN t.lo_muted ELSE t.hi_muted END) AS muted,
              (SELECT COUNT(*) FROM messages m2
                 WHERE m2.receiver_id = $1
                   AND m2.sender_id = (CASE WHEN t.user_lo = $1 THEN t.user_hi ELSE t.user_lo END)
                   AND m2.created_at > COALESCE(CASE WHEN t.user_lo = $1 THEN GREATEST(t.lo_read_at, t.lo_cleared_at) ELSE GREATEST(t.hi_read_at, t.hi_cleared_at) END, 'epoch')
              )::int AS unread
       FROM dm_threads t
       JOIN users u ON u.id = CASE WHEN t.user_lo = $1 THEN t.user_hi ELSE t.user_lo END
       LEFT JOIN LATERAL (
         SELECT content, created_at, sender_id FROM messages m
          WHERE LEAST(m.sender_id, m.receiver_id) = t.user_lo
            AND GREATEST(m.sender_id, m.receiver_id) = t.user_hi
            AND m.created_at > COALESCE(CASE WHEN t.user_lo = $1 THEN t.lo_cleared_at ELSE t.hi_cleared_at END, 'epoch')
          ORDER BY m.created_at DESC LIMIT 1
       ) lm ON true
       WHERE (t.user_lo = $1 OR t.user_hi = $1)
         AND (t.accepted = true OR t.requester_id = $1)
         AND NOT (CASE WHEN t.user_lo = $1 THEN t.lo_hidden ELSE t.hi_hidden END)
       ORDER BY COALESCE(lm.created_at, t.created_at) DESC`,
      [req.user.id]
    );
    const conversations = result.rows
      .filter((r) => !blocked.includes(r.other_id))
      .map((r) => ({ ...r, online: isOnline(r.other_id) }));
    res.json({ conversations });
  } catch (err) { next(err); }
});

// POST /api/messages/:userId/read — mark this conversation read (clears unread)
router.post('/:userId/read', authenticateToken, async (req, res, next) => {
  try {
    const { lo, hi, mine } = pair(req.user.id, req.params.userId);
    await pool.query(
      `UPDATE dm_threads SET ${mine}_read_at = NOW() WHERE user_lo=$1 AND user_hi=$2`, [lo, hi]
    );
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// POST /api/messages/:userId/mute  { muted } — mute/unmute a conversation
router.post('/:userId/mute', authenticateToken, async (req, res, next) => {
  try {
    const muted = req.body.muted !== false;
    const { lo, hi, mine } = pair(req.user.id, req.params.userId);
    await pool.query(
      `UPDATE dm_threads SET ${mine}_muted = $3 WHERE user_lo=$1 AND user_hi=$2`, [lo, hi, muted]
    );
    res.json({ muted });
  } catch (err) { next(err); }
});

// GET /api/messages/requests — incoming pending requests (before /:userId)
router.get('/requests', authenticateToken, async (req, res, next) => {
  try {
    const blocked = await getBlockedIds(req.user.id, pool);
    const { rows } = await pool.query(
      `SELECT u.id AS from_id, u.username AS from_username, u.avatar_url AS from_avatar, t.created_at,
              (SELECT content FROM messages m
                 WHERE LEAST(m.sender_id, m.receiver_id) = t.user_lo
                   AND GREATEST(m.sender_id, m.receiver_id) = t.user_hi
                 ORDER BY m.created_at DESC LIMIT 1) AS preview
       FROM dm_threads t
       JOIN users u ON u.id = t.requester_id
       WHERE (t.user_lo = $1 OR t.user_hi = $1) AND t.accepted = false AND t.requester_id <> $1
       ORDER BY t.created_at DESC`,
      [req.user.id]
    );
    res.json({ requests: rows.filter((r) => !blocked.includes(r.from_id)) });
  } catch (err) { next(err); }
});

// POST /api/messages/:userId/accept — accept a pending request FROM :userId
router.post('/:userId/accept', authenticateToken, async (req, res, next) => {
  try {
    const { userId } = req.params;
    const { lo, hi } = pair(req.user.id, userId);
    const upd = await pool.query(
      `UPDATE dm_threads SET accepted = true
        WHERE user_lo = $1 AND user_hi = $2 AND accepted = false AND requester_id = $3 RETURNING 1`,
      [lo, hi, userId]
    );
    if (!upd.rows.length) return res.status(404).json({ error: 'No pending request from this user' });
    await pool.query(`DELETE FROM notifications WHERE user_id=$1 AND actor_id=$2 AND type='message_request'`, [req.user.id, userId]).catch(() => {});
    emitToUser(userId, 'dm:accepted', { by: req.user.id });
    res.json({ accepted: true });
  } catch (err) { next(err); }
});

// POST /api/messages/:userId/decline — decline + delete the request and its messages
router.post('/:userId/decline', authenticateToken, async (req, res, next) => {
  try {
    const { userId } = req.params;
    const { lo, hi } = pair(req.user.id, userId);
    const del = await pool.query(
      `DELETE FROM dm_threads WHERE user_lo=$1 AND user_hi=$2 AND accepted=false AND requester_id=$3 RETURNING 1`,
      [lo, hi, userId]
    );
    if (del.rows.length) {
      await pool.query(`DELETE FROM messages WHERE (sender_id=$1 AND receiver_id=$2) OR (sender_id=$2 AND receiver_id=$1)`, [req.user.id, userId]);
    }
    await pool.query(`DELETE FROM notifications WHERE user_id=$1 AND actor_id=$2 AND type='message_request'`, [req.user.id, userId]).catch(() => {});
    res.json({ declined: true });
  } catch (err) { next(err); }
});

// GET /api/messages/:userId — messages between us, respecting MY cleared_at
router.get('/:userId', authenticateToken, async (req, res, next) => {
  try {
    const { userId } = req.params;
    const { lo, hi, mine } = pair(req.user.id, userId);
    const t = (await pool.query(`SELECT ${mine}_cleared_at AS cleared FROM dm_threads WHERE user_lo=$1 AND user_hi=$2`, [lo, hi])).rows[0];
    const cleared = t?.cleared || new Date(0);
    const result = await pool.query(
      `SELECT m.id, m.content, m.created_at, m.sender_id = $1 AS is_mine
       FROM messages m
       WHERE ((m.sender_id = $1 AND m.receiver_id = $2) OR (m.sender_id = $2 AND m.receiver_id = $1))
         AND m.created_at > $3
       ORDER BY m.created_at ASC LIMIT 100`,
      [req.user.id, userId, cleared]
    );
    res.json({ messages: result.rows });
  } catch (err) { next(err); }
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
      if (userId === req.user.id) return res.status(400).json({ error: 'You cannot message yourself.' });

      const target = await pool.query('SELECT 1 FROM users WHERE id = $1', [userId]);
      if (!target.rows.length) return res.status(404).json({ error: 'User not found' });

      // Block: neither side can message the other.
      const blocked = await getBlockedIds(req.user.id, pool);
      if (blocked.includes(userId)) return res.status(403).json({ error: 'You cannot message this user.' });

      const { lo, hi, theirs } = pair(req.user.id, userId);
      const existing = (await pool.query(
        'SELECT accepted, lo_muted, hi_muted FROM dm_threads WHERE user_lo=$1 AND user_hi=$2', [lo, hi]
      )).rows[0];
      const isNewThread = !existing;
      let accepted = !!existing?.accepted;
      const recipientMuted = existing ? !!existing[`${theirs}_muted`] : false;

      if (isNewThread) {
        // Dream-matched users chat directly (no request gate).
        const matched = await pool.query(
          `SELECT 1 FROM dream_matches dm
             JOIN dreams d1 ON d1.id = dm.dream_id_1
             JOIN dreams d2 ON d2.id = dm.dream_id_2
            WHERE (d1.user_id = $1 AND d2.user_id = $2) OR (d1.user_id = $2 AND d2.user_id = $1)
            LIMIT 1`,
          [req.user.id, userId]
        );
        accepted = matched.rows.length > 0;
        if (!accepted) {
          // Rate-limit new requests to strangers (matched users are exempt).
          const recent = await pool.query(
            `SELECT COUNT(*)::int n FROM dm_threads WHERE requester_id=$1 AND accepted=false AND created_at > NOW() - INTERVAL '1 hour'`,
            [req.user.id]
          );
          if (recent.rows[0].n >= REQUEST_LIMIT_PER_HOUR) {
            return res.status(429).json({ error: 'Too many new message requests. Please try again later.' });
          }
        }
        await pool.query(
          `INSERT INTO dm_threads (user_lo, user_hi, requester_id, accepted) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
          [lo, hi, req.user.id, accepted]
        );
      }

      const result = await pool.query(
        `INSERT INTO messages (id, sender_id, receiver_id, content)
         VALUES (gen_random_uuid(), $1, $2, $3) RETURNING id, content, created_at`,
        [req.user.id, userId, content]
      );
      // A new message un-hides the thread for both (undo a prior "delete conversation").
      await pool.query('UPDATE dm_threads SET lo_hidden=false, hi_hidden=false WHERE user_lo=$1 AND user_hi=$2', [lo, hi]);

      const msg = result.rows[0];
      emitToUser(userId, 'dm:new', { id: msg.id, content: msg.content, created_at: msg.created_at, sender_id: req.user.id });

      if (isNewThread && !accepted) {
        await pool.query(
          `INSERT INTO notifications (user_id, actor_id, type, message) VALUES ($1, $2, 'message_request', $3)`,
          [userId, req.user.id, `${req.user.username || 'Someone'} wants to message you`]
        ).catch(() => {});
        emitToUser(userId, 'notif:new', { type: 'message_request', from: req.user.id });
        pushToUser(userId, { title: 'Message request', body: `${req.user.username || 'Someone'} wants to message you`, data: { type: 'message_request', from: req.user.id } }).catch(() => {});
      } else if (!recipientMuted) {
        // Muted conversations do not push.
        pushToUser(userId, { title: 'New message', body: content.slice(0, 120), data: { type: 'dm', from: req.user.id, fromName: req.user.username || '' } }).catch(() => {});
      }

      res.json({ message: msg, pending: !accepted });
    } catch (err) { next(err); }
  }
);

// DELETE /api/messages/:userId/:messageId — unsend one of YOUR OWN messages (both sides)
router.delete('/:userId/:messageId', authenticateToken, async (req, res, next) => {
  try {
    const { userId, messageId } = req.params;
    const del = await pool.query(
      'DELETE FROM messages WHERE id = $1 AND sender_id = $2 AND receiver_id = $3',
      [messageId, req.user.id, userId]
    );
    if (del.rowCount === 0) return res.status(404).json({ error: 'Message not found or not yours' });
    emitToUser(userId, 'dm:deleted', { id: messageId, from: req.user.id });
    res.json({ deleted: true });
  } catch (err) { next(err); }
});

// DELETE /api/messages/:userId — clear MY view of the chat (per-user, not the
// other person's). With ?thread=1 it also hides the thread from my list ("delete
// conversation"); a new incoming message un-hides it. Nothing is deleted for the peer.
router.delete('/:userId', authenticateToken, async (req, res, next) => {
  try {
    const { lo, hi, mine } = pair(req.user.id, req.params.userId);
    const hide = req.query.thread === '1';
    await pool.query(
      `UPDATE dm_threads
          SET ${mine}_cleared_at = NOW(), ${mine}_read_at = NOW()${hide ? `, ${mine}_hidden = true` : ''}
        WHERE user_lo=$1 AND user_hi=$2`,
      [lo, hi]
    );
    res.json({ cleared: true, hidden: hide });
  } catch (err) { next(err); }
});

// POST /api/messages/:userId/report — send this conversation to moderators.
//
// The recent exchange is snapshotted onto the report rather than read live
// later: the sender can delete their own messages, which is the first thing
// someone does after being reported, and a snapshot means moderators read the
// reported moment instead of holding an open window onto a private chat.
router.post(
  '/:userId/report',
  authenticateToken,
  [
    body('category').optional().trim().isIn(REPORT_CATEGORIES).withMessage('Unknown report category'),
    body('reason').optional().trim().isLength({ max: 500 }),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg || 'Invalid report' });
    try {
      const peerId = req.params.userId;
      if (peerId === req.user.id) return res.status(400).json({ error: 'You cannot report yourself.' });

      // Both names from the database rather than the JWT: username is only on the
      // token if it was minted with one, and a mislabelled snapshot is worse than
      // an extra column in a query we are already running.
      const who = await pool.query('SELECT id, username FROM users WHERE id = ANY($1::uuid[])', [[req.user.id, peerId]]);
      const peer = who.rows.find((u) => u.id === peerId);
      const me = who.rows.find((u) => u.id === req.user.id);
      if (!peer) return res.status(404).json({ error: 'That account no longer exists.' });

      // Newest first so the cap keeps the most recent exchange, then reversed
      // because the snapshot reads oldest-first like the chat does.
      const thread = await pool.query(
        `SELECT sender_id, content, created_at
           FROM messages
          WHERE (sender_id = $1 AND receiver_id = $2) OR (sender_id = $2 AND receiver_id = $1)
          ORDER BY created_at DESC
          LIMIT $3`,
        [req.user.id, peerId, MAX_MESSAGES]
      );

      const evidence = buildEvidence({
        messages: thread.rows.reverse(),
        reporterId: req.user.id,
        reportedName: peer.username || 'user',
        reporterName: me?.username || 'reporter',
      });

      const category = req.body.category || 'other';
      const note = (req.body.reason || '').slice(0, 500);
      const reason = note ? `DM report (${category}): ${note}` : `DM report (${category})`;

      // One open report per reporter/reported pair: reporting again refreshes
      // the evidence instead of adding a row, so the queue can't be flooded —
      // while still letting someone report a second incident.
      const open = await pool.query(
        `SELECT id FROM reports
          WHERE reporter_id = $1 AND reported_user_id = $2 AND status = 'pending'
            AND dream_id IS NULL AND comment_id IS NULL
          LIMIT 1`,
        [req.user.id, peerId]
      );
      if (open.rows[0]) {
        await pool.query(
          'UPDATE reports SET reason = $1, evidence = $2, created_at = NOW() WHERE id = $3',
          [reason, evidence, open.rows[0].id]
        );
      } else {
        await pool.query(
          'INSERT INTO reports (reporter_id, reported_user_id, reason, evidence) VALUES ($1, $2, $3, $4)',
          [req.user.id, peerId, reason, evidence]
        );
      }

      res.json({ reported: true });
    } catch (err) { next(err); }
  }
);

module.exports = router;
