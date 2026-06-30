// ─────────────────────────────────────────────────────────────────────────
//  Reddit-style feed API. Posts ARE public dreams; comments are threaded;
//  engagement is up/down votes (net score). Reuses the existing AI pipeline
//  for the optional generated visual.
// ─────────────────────────────────────────────────────────────────────────
const express = require('express');
const router = express.Router();
const { body, param, validationResult } = require('express-validator');
const pool = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const { analyzeDream, generateDreamImage } = require('../services/aiService');
const { uploadImages } = require('../services/cloudinaryService');
const { generateDreamVideo } = require('../services/videoService');
const { embedText, dreamEmbeddingText, toVectorLiteral } = require('../services/embeddingService');
const { getBlockedIds } = require('../services/moderation');
const { isTextSafe } = require('../services/moderationAI');
const { spendCoins, refund, getPrice, CoinError } = require('../services/coinService');
const crypto = require('crypto');
const logger = require('../config/logger');

const GROUP = 'Dreams'; // single community for now (label: d/Dreams)
const PAGE = 15;

const mediaType = (d) => (d.video_url ? 'video' : d.image_url ? 'image' : 'none');
const shapePost = (r) => {
  const anon = !!r.is_anonymous;
  return {
    id: r.id,
    group: GROUP,
    // Anonymous posts never expose the author's id, name, or avatar to anyone.
    author_id: anon ? null : r.user_id,
    author: anon ? 'Anonymous' : r.username,
    author_avatar: anon ? null : r.avatar_url,
    is_anonymous: anon,
    title: r.title || 'Untitled dream',
    body: r.transcript || '',
    media_type: mediaType(r),
    media_url: r.video_url || r.image_url || null,
    image_url: r.image_url || null,
    video_url: r.video_url || null,
    score: Number(r.score || 0),
    comment_count: Number(r.comment_count || 0),
    my_vote: Number(r.my_vote || 0),
    created_at: r.created_at,
  };
};

// ── GET /api/posts/search?q=... — search public dreams by text, mood, symbol ──
router.get('/search', authenticateToken, async (req, res, next) => {
  try {
    const q = (req.query.q || '').trim();
    if (q.length < 1) return res.json({ posts: [] });
    const like = `%${q}%`;
    const blocked = await getBlockedIds(req.user.id, pool);
    const { rows } = await pool.query(
      `SELECT d.id, d.user_id, d.title, d.transcript, d.image_url, d.video_url,
              d.score, d.comment_count, d.created_at, d.is_anonymous,
              u.username, u.avatar_url,
              COALESCE(v.value, 0) AS my_vote
       FROM dreams d
       JOIN users u ON u.id = d.user_id
       LEFT JOIN votes v ON v.target_id = d.id AND v.target_type = 'post' AND v.user_id = $1
       WHERE d.is_public = true
         AND d.user_id <> ALL($2::uuid[])
         AND ( d.title ILIKE $3 OR d.transcript ILIKE $3 OR d.mood ILIKE $3
            OR EXISTS (SELECT 1 FROM unnest(d.symbols) s WHERE s ILIKE $3)
            OR EXISTS (SELECT 1 FROM unnest(d.themes)  t WHERE t ILIKE $3) )
       ORDER BY d.score DESC, d.created_at DESC
       LIMIT 30`,
      [req.user.id, blocked, like]
    );
    res.json({ posts: rows.map(shapePost) });
  } catch (err) { next(err); }
});

// ── GET /api/posts?sort=hot|new|top&cursor=<offset> ──────────────────────────
router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const sort = ['hot', 'new', 'top'].includes(req.query.sort) ? req.query.sort : 'hot';
    const offset = Math.max(0, parseInt(req.query.cursor, 10) || 0);
    const blocked = await getBlockedIds(req.user.id, pool);

    const orderBy = sort === 'new'
      ? 'd.created_at DESC'
      : sort === 'top'
        ? 'd.score DESC, d.created_at DESC'
        // hot: score decayed by age (Reddit-ish)
        : '(d.score + 1) / POWER(EXTRACT(EPOCH FROM (NOW() - d.created_at)) / 3600 + 2, 1.5) DESC';

    const { rows } = await pool.query(
      `SELECT d.id, d.user_id, d.title, d.transcript, d.image_url, d.video_url,
              d.score, d.comment_count, d.created_at, d.is_anonymous,
              u.username, u.avatar_url,
              COALESCE(v.value, 0) AS my_vote
       FROM dreams d
       JOIN users u ON u.id = d.user_id
       LEFT JOIN votes v ON v.target_id = d.id AND v.target_type = 'post' AND v.user_id = $1
       WHERE d.is_public = true
         AND u.show_in_feed = true
         AND d.user_id <> ALL($2::uuid[])
       ORDER BY ${orderBy}
       LIMIT ${PAGE} OFFSET ${offset}`,
      [req.user.id, blocked]
    );
    res.json({ posts: rows.map(shapePost), nextCursor: rows.length === PAGE ? offset + PAGE : null });
  } catch (err) { next(err); }
});

// ── GET /api/posts/:id ───────────────────────────────────────────────────────
router.get('/:id', authenticateToken, param('id').isUUID(), async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid id' });
  try {
    const { rows } = await pool.query(
      `SELECT d.id, d.user_id, d.title, d.transcript, d.image_url, d.video_url,
              d.score, d.comment_count, d.created_at, d.is_anonymous, u.username, u.avatar_url,
              COALESCE(v.value, 0) AS my_vote
       FROM dreams d JOIN users u ON u.id = d.user_id
       LEFT JOIN votes v ON v.target_id = d.id AND v.target_type = 'post' AND v.user_id = $1
       WHERE d.id = $2`,
      [req.user.id, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Post not found' });
    res.json({ post: shapePost(rows[0]) });
  } catch (err) { next(err); }
});

// ── POST /api/posts  { title, body, withMedia } ──────────────────────────────
router.post('/', authenticateToken,
  [
    body('title').trim().isLength({ min: 1, max: 100 }).withMessage('Title required (max 100)'),
    body('body').optional().trim().isLength({ max: 5000 }),
    body('withImage').optional().isBoolean(),
    body('withVideo').optional().isBoolean(),
    body('withMedia').optional().isBoolean(), // legacy alias = image + video
    body('isPublic').optional().isBoolean(),
    body('anonymous').optional().isBoolean(),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const title = req.body.title.trim();
      const bodyText = (req.body.body || '').trim();
      const truthy = (v) => v === true || v === 'true';
      const legacy = truthy(req.body.withMedia);
      const withVideo = legacy || truthy(req.body.withVideo);
      // A video needs a poster image, so video implies image.
      const withImage = withVideo || legacy || truthy(req.body.withImage);
      const withMedia = withImage; // any AI visual triggers the generation path
      // Default to public unless the user explicitly chose private (save to profile).
      const wantPublic = req.body.isPublic === undefined ? true : (req.body.isPublic === true || req.body.isPublic === 'true');
      const isAnonymous = truthy(req.body.anonymous);
      const promptText = `${title}. ${bodyText}`.trim();

      // Safety check on title+body — private posts skip the public-feed requirement
      const moderation = await isTextSafe(promptText);
      const isPublic = wantPublic && moderation.safe;

      let imageUrl = null, imageUrls = [], cloudinaryIds = [], analysis = {};
      let coinJob = null; // { jobId, action } — set only when coins were actually debited
      if (withMedia) {
        const action = withVideo ? 'spend_generation_video' : 'spend_generation_image';
        // Free daily quota: image-only generations are free up to a per-day limit, so a
        // brand-new (0-coin) user can still use the core feature. Video is always paid.
        let isFree = false;
        if (!withVideo) {
          const freeLimit = (await getPrice('free_daily_image')) || 0;
          if (freeLimit > 0) {
            const used = await pool.query(
              "SELECT COUNT(*)::int n FROM dreams WHERE user_id=$1 AND image_url IS NOT NULL AND video_url IS NULL AND created_at > NOW() - INTERVAL '24 hours'",
              [req.user.id]
            );
            isFree = used.rows[0].n < freeLimit;
          }
        }
        // Charge coins only when it's not covered by the free quota.
        if (!isFree) {
          const jobId = crypto.randomUUID();
          try {
            await spendCoins({ userId: req.user.id, action, txType: 'spend_generation',
              referenceId: jobId, metadata: { kind: withVideo ? 'video' : 'image' } });
          } catch (e) {
            if (e instanceof CoinError && e.code === 'INSUFFICIENT') {
              const cost = await getPrice(action);
              return res.status(402).json({ error: 'Not enough coins for AI generation.', needed: cost, action });
            }
            if (e instanceof CoinError) return res.status(503).json({ error: 'AI generation is temporarily unavailable.' });
            throw e;
          }
          coinJob = { jobId, action };
        }
        try {
          analysis = await analyzeDream(promptText).catch(() => ({}));
          const buffers = await generateDreamImage({ ...analysis, transcript: promptText });
          const uploaded = await uploadImages(buffers);
          imageUrls = uploaded.map((r) => r.url);
          cloudinaryIds = uploaded.map((r) => r.publicId);
          imageUrl = imageUrls[0] || null;
          if (!imageUrl) throw new Error('no image produced');
        } catch (genErr) {
          if (coinJob) {
            const cost = await getPrice(coinJob.action);
            if (cost) await refund({ userId: req.user.id, amount: cost, referenceId: coinJob.jobId, metadata: { reason: 'generation_failed' } }).catch(() => {});
          }
          return res.status(502).json({ error: coinJob ? 'Dream visual generation failed — your coins were refunded.' : 'Dream visual generation failed. Please try again.' });
        }
      }

      const { rows } = await pool.query(
        `INSERT INTO dreams
           (id, user_id, transcript, image_url, image_urls, cloudinary_ids,
            symbols, emotions, themes, mood, title, language, is_public, is_anonymous, score, comment_count)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'english', $11, $12, 0, 0)
         RETURNING *`,
        [
          req.user.id, bodyText || title, imageUrl,
          JSON.stringify(imageUrls), JSON.stringify(cloudinaryIds),
          analysis.symbols || [], analysis.emotions || [], analysis.themes || [],
          analysis.mood || 'mysterious', title.substring(0, 100), isPublic, isAnonymous,
        ]
      );
      const dream = rows[0];

      if (!moderation.safe) {
        pool.query(`INSERT INTO reports (reporter_id, dream_id, reported_user_id, reason) VALUES ($1,$2,$1,$3)`,
          [req.user.id, dream.id, `auto-moderation: ${moderation.reason || 'flagged'}`]).catch(() => {});
      }
      if (withVideo && imageUrl) generateDreamVideo(dream.id, imageUrl, pool).catch(async () => {
        // Video failed but the user got the image — refund the video premium (video − image cost).
        try {
          const img = await getPrice('spend_generation_image');
          const vid = await getPrice('spend_generation_video');
          const premium = Math.max(0, (vid || 0) - (img || 0));
          if (premium > 0) await refund({ userId: req.user.id, amount: premium, referenceId: coinJob?.jobId, metadata: { reason: 'video_failed_partial_refund' } });
        } catch (_) {}
      });
      // Embed for feed ranking / matching (background, degrades quietly)
      (async () => {
        const vec = await embedText(dreamEmbeddingText(dream));
        if (vec) await pool.query('UPDATE dreams SET embedding = $1::vector WHERE id = $2', [toVectorLiteral(vec), dream.id]);
      })().catch(() => {});

      res.status(201).json({ post: shapePost({ ...dream, username: req.user.username, my_vote: 0 }), moderated: !moderation.safe });
    } catch (err) { next(err); }
  }
);

// Fire-and-forget activity notification (in-app row + push). Never self-notifies.
// `anonymous` stores a NULL actor so the recipient can't tell who it was
// (used for anonymous comments; upvotes are anonymized at the read query instead).
async function notifyActivity({ ownerId, actorId, type, dreamId, message, dedupe, anonymous }) {
  try {
    if (!ownerId || ownerId === actorId) return;
    if (dedupe) {
      const r = await pool.query(
        'SELECT 1 FROM notifications WHERE user_id=$1 AND actor_id=$2 AND type=$3 AND dream_id=$4 LIMIT 1',
        [ownerId, actorId, type, dreamId]
      );
      if (r.rows.length) return; // already notified (e.g. re-liking)
    }
    await pool.query(
      'INSERT INTO notifications (user_id, actor_id, type, dream_id, message) VALUES ($1,$2,$3,$4,$5)',
      [ownerId, anonymous ? null : actorId, type, dreamId, message]
    );
    require('../services/pushService').pushToUser(ownerId, {
      title: type === 'like' ? 'New upvote' : 'New comment',
      body: message,
      data: { type, dreamId },
    }).catch(() => {});
  } catch (_) { /* notifications must never break the main action */ }
}

// ── POST /api/posts/vote  { targetId, targetType, value } ────────────────────
router.post('/vote', authenticateToken,
  [
    body('targetId').isUUID(),
    body('targetType').isIn(['post', 'comment']),
    body('value').isIn([1, -1, '1', '-1']),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid vote' });
    try {
      const { targetId, targetType } = req.body;
      const value = Number(req.body.value);

      const existing = await pool.query('SELECT value FROM votes WHERE user_id=$1 AND target_id=$2', [req.user.id, targetId]);
      let myVote;
      if (existing.rows.length && existing.rows[0].value === value) {
        await pool.query('DELETE FROM votes WHERE user_id=$1 AND target_id=$2', [req.user.id, targetId]);
        myVote = 0;
      } else {
        await pool.query(
          `INSERT INTO votes (user_id, target_id, target_type, value) VALUES ($1,$2,$3,$4)
           ON CONFLICT (user_id, target_id) DO UPDATE SET value = EXCLUDED.value, target_type = EXCLUDED.target_type`,
          [req.user.id, targetId, targetType, value]
        );
        myVote = value;
      }
      // Recompute net score from the source-of-truth votes rows
      const sum = await pool.query('SELECT COALESCE(SUM(value),0) AS s FROM votes WHERE target_id=$1', [targetId]);
      const score = Number(sum.rows[0].s);
      if (targetType === 'comment') {
        await pool.query('UPDATE comments SET score = $1 WHERE id = $2', [score, targetId]);
      } else {
        // Also keep the legacy like_count = number of upvotes so it isn't stuck at 0.
        await pool.query(
          `UPDATE dreams SET score = $1,
                  like_count = (SELECT COUNT(*) FROM votes WHERE target_id = $2 AND value = 1)
           WHERE id = $2`,
          [score, targetId]
        );
      }

      res.json({ score, my_vote: myVote });

      // Notify the post owner on a fresh upvote — WITHOUT revealing who (req: anonymous upvotes).
      // We keep the real actor_id for de-duping, but the read query blanks it for 'like'.
      if (targetType === 'post' && myVote === 1) {
        const o = await pool.query('SELECT user_id, title FROM dreams WHERE id=$1', [targetId]);
        if (o.rows[0]) notifyActivity({
          ownerId: o.rows[0].user_id, actorId: req.user.id, type: 'like', dreamId: targetId,
          message: `Someone upvoted "${o.rows[0].title || 'your dream'}"`, dedupe: true,
        });
      }
    } catch (err) { next(err); }
  }
);

// ── GET /api/posts/:id/comments — flat list (client builds the tree) ─────────
router.get('/:id/comments', authenticateToken, param('id').isUUID(), async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT c.id, c.parent_comment_id, c.user_id, c.content AS body, c.score, c.created_at, c.is_anonymous,
              u.username AS author, u.avatar_url AS author_avatar,
              COALESCE(v.value, 0) AS my_vote
       FROM comments c
       JOIN users u ON u.id = c.user_id
       LEFT JOIN votes v ON v.target_id = c.id AND v.target_type = 'comment' AND v.user_id = $1
       WHERE c.dream_id = $2
       ORDER BY c.created_at ASC
       LIMIT 500`,
      [req.user.id, req.params.id]
    );
    // Anonymous comments never expose the author's id, name, or avatar.
    res.json({ comments: rows.map((c) => ({
      ...c,
      user_id: c.is_anonymous ? null : c.user_id,
      author: c.is_anonymous ? 'Anonymous' : c.author,
      author_avatar: c.is_anonymous ? null : c.author_avatar,
      score: Number(c.score || 0),
      my_vote: Number(c.my_vote || 0),
    })) });
  } catch (err) { next(err); }
});

// ── POST /api/posts/:id/comments  { body, parentCommentId } ──────────────────
router.post('/:id/comments', authenticateToken,
  [param('id').isUUID(), body('body').trim().isLength({ min: 1, max: 2000 }),
   body('parentCommentId').optional({ nullable: true }).isUUID(), body('anonymous').optional().isBoolean()],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Comment required' });
    try {
      const parent = req.body.parentCommentId || null;
      const anon = req.body.anonymous === true || req.body.anonymous === 'true';
      const { rows } = await pool.query(
        `INSERT INTO comments (id, dream_id, user_id, content, parent_comment_id, score, is_anonymous)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, 0, $5)
         RETURNING id, parent_comment_id, user_id, content AS body, score, created_at, is_anonymous`,
        [req.params.id, req.user.id, req.body.body.trim(), parent, anon]
      );
      await pool.query('UPDATE dreams SET comment_count = comment_count + 1 WHERE id = $1', [req.params.id]);
      res.status(201).json({
        comment: {
          ...rows[0],
          user_id: anon ? null : rows[0].user_id,
          score: 0, my_vote: 0,
          author: anon ? 'Anonymous' : req.user.username,
          author_avatar: null,
        },
      });

      // Notify: a reply pings the parent comment's author; a top-level comment pings the post owner.
      // Anonymous comments hide the commenter's identity in the notification too.
      const who = anon ? 'Someone' : `@${req.user.username}`;
      const owner = await pool.query('SELECT user_id, title FROM dreams WHERE id=$1', [req.params.id]);
      const dreamTitle = owner.rows[0]?.title || 'your dream';
      if (parent) {
        const pc = await pool.query('SELECT user_id FROM comments WHERE id=$1', [parent]);
        if (pc.rows[0]) notifyActivity({
          ownerId: pc.rows[0].user_id, actorId: req.user.id, type: 'comment', dreamId: req.params.id,
          message: `${who} replied to your comment`, anonymous: anon,
        });
      } else if (owner.rows[0]) {
        notifyActivity({
          ownerId: owner.rows[0].user_id, actorId: req.user.id, type: 'comment', dreamId: req.params.id,
          message: `${who} commented on "${dreamTitle}"`, anonymous: anon,
        });
      }
    } catch (err) { next(err); }
  }
);

module.exports = router;
