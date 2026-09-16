// ─────────────────────────────────────────────────────────────────────────
//  Reddit-style feed API. Posts ARE public dreams; comments are threaded;
//  engagement is up/down votes (net score). Reuses the existing AI pipeline
//  for the optional generated visual.
// ─────────────────────────────────────────────────────────────────────────
const express = require('express');
const router = express.Router();
const { body, param, validationResult } = require('express-validator');
const pool = require('../config/database');
const { authenticateToken, optionalAuth } = require('../middleware/auth');
const { analyzeDream, generateDreamImage } = require('../services/aiService');
const { uploadImages } = require('../services/cloudinaryService');
const { embedText, dreamEmbeddingText, toVectorLiteral } = require('../services/embeddingService');
const { getBlockedIds } = require('../services/moderation');
const { isTextSafe, isImageSafe } = require('../services/moderationAI');
const { spendCoins, refund, getPrice, CoinError } = require('../services/coinService');
const { aiGenerateLimiter, postCreateLimiter } = require('../middleware/rateLimiter');
const { runDreamMatching } = require('../services/matchingService');
const { bumpStreak } = require('../utils/streak');
const { broadcastDreamPin } = require('../services/mapBroadcast');
const { coarsen } = require('../utils/coarseLocation');
const { GROUP, shapePost } = require('../utils/postShape');
const { getSettings } = require('../services/appSettings');
const crypto = require('crypto');

// Daily cap + free allowance live in services/aiQuota so the create path here
// and the regenerate path in routes/dreams can't drift apart.
const { claimAiSlot, releaseAiSlot, isFreeGeneration } = require('../services/aiQuota');
const logger = require('../config/logger');

const PAGE = 15;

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
              d.mood, d.symbols, COALESCE(d.dreamt_count, 0) AS dreamt_count,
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

// ── GET /api/posts/saved — the user's bookmarked posts (newest saved first) ──
// Declared before "/:id" so it isn't captured by the id route.
router.get('/saved', authenticateToken, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT d.id, d.user_id, d.title, d.transcript, d.image_url, d.video_url,
              d.score, d.comment_count, d.created_at, d.is_anonymous,
              d.mood, d.symbols, COALESCE(d.dreamt_count, 0) AS dreamt_count,
              u.username, u.avatar_url,
              COALESCE(v.value, 0) AS my_vote,
              true AS my_save
       FROM saved_posts sp
       JOIN dreams d ON d.id = sp.dream_id
       JOIN users  u ON u.id = d.user_id
       LEFT JOIN votes v ON v.target_id = d.id AND v.target_type = 'post' AND v.user_id = $1
       WHERE sp.user_id = $1
       ORDER BY sp.created_at DESC
       LIMIT 100`,
      [req.user.id]
    );
    res.json({ posts: rows.map(shapePost) });
  } catch (err) { next(err); }
});

// ── GET /api/posts?sort=hot|new|top&cursor=<offset> ──────────────────────────
// optionalAuth: signed-in users get their my_vote/my_save + block-filtering;
// logged-out guests get the same public feed with those personalised bits blank.
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const sort = ['hot', 'new', 'top'].includes(req.query.sort) ? req.query.sort : 'hot';
    const offset = Math.max(0, parseInt(req.query.cursor, 10) || 0);
    const uid = req.user?.id || null;
    const blocked = uid ? await getBlockedIds(uid, pool) : [];

    const orderBy = sort === 'new'
      ? 'd.created_at DESC'
      : sort === 'top'
        ? 'd.score DESC, d.created_at DESC'
        // hot: score decayed by age (Reddit-ish)
        : '(d.score + 1) / POWER(EXTRACT(EPOCH FROM (NOW() - d.created_at)) / 3600 + 2, 1.5) DESC';

    const { rows } = await pool.query(
      `SELECT d.id, d.user_id, d.title, d.transcript, d.image_url, d.video_url,
              d.score, d.comment_count, d.created_at, d.is_anonymous,
              d.mood, d.symbols, COALESCE(d.dreamt_count, 0) AS dreamt_count,
              u.username, u.avatar_url,
              COALESCE(v.value, 0) AS my_vote,
              (sp.user_id IS NOT NULL) AS my_save
       FROM dreams d
       JOIN users u ON u.id = d.user_id
       LEFT JOIN votes v ON v.target_id = d.id AND v.target_type = 'post' AND v.user_id = $1
       LEFT JOIN saved_posts sp ON sp.dream_id = d.id AND sp.user_id = $1
       WHERE d.is_public = true
         AND u.show_in_feed = true
         AND d.user_id <> ALL($2::uuid[])
       ORDER BY ${orderBy}
       LIMIT ${PAGE} OFFSET ${offset}`,
      [uid, blocked]
    );
    res.json({ posts: rows.map(shapePost), nextCursor: rows.length === PAGE ? offset + PAGE : null });
  } catch (err) { next(err); }
});

// ── GET /api/posts/:id ───────────────────────────────────────────────────────
router.get('/:id', optionalAuth, param('id').isUUID(), async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid id' });
  try {
    const uid = req.user?.id || null;
    const { rows } = await pool.query(
      // mood / symbols / dreamt_count are selected by the FEED query but were
      // missing here, so opening a dream dropped its mood pill and symbol chips:
      // you tapped through for more and got less, losing exactly the AI analysis
      // the app exists to produce. shapePost already maps these — the columns
      // simply were not fetched. Keep this list in step with the feed select.
      `SELECT d.id, d.user_id, d.title, d.transcript, d.image_url, d.video_url,
              d.score, d.comment_count, d.created_at, d.is_anonymous, d.is_public,
              d.mood, d.symbols, COALESCE(d.dreamt_count, 0) AS dreamt_count,
              u.username, u.avatar_url,
              COALESCE(v.value, 0) AS my_vote,
              (sp.user_id IS NOT NULL) AS my_save
       FROM dreams d JOIN users u ON u.id = d.user_id
       LEFT JOIN votes v ON v.target_id = d.id AND v.target_type = 'post' AND v.user_id = $1
       LEFT JOIN saved_posts sp ON sp.dream_id = d.id AND sp.user_id = $1
       WHERE d.id = $2`,
      [uid, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Post not found' });
    // A private dream is its author's alone. This guard used to be scoped to
    // `!req.user`, so merely being signed in was enough to read anyone's private
    // dream by direct id. Guests and other users are now treated identically;
    // only the author gets through.
    if (!rows[0].is_public && rows[0].user_id !== uid) {
      return res.status(404).json({ error: 'Post not found' });
    }
    res.json({ post: shapePost(rows[0]) });
  } catch (err) { next(err); }
});

// ── POST /api/posts  { title, body, withMedia } ──────────────────────────────
router.post('/', authenticateToken, postCreateLimiter, aiGenerateLimiter,
  [
    body('title').trim().isLength({ min: 1, max: 100 }).withMessage('Title required (max 100)'),
    body('body').optional().trim().isLength({ max: 10000 }),
    body('withImage').optional().isBoolean(),
    body('withVideo').optional().isBoolean(),
    body('withMedia').optional().isBoolean(), // legacy alias = image + video
    body('isPublic').optional().isBoolean(),
    body('anonymous').optional().isBoolean(),
    body('lat').optional({ nullable: true }).isFloat({ min: -90, max: 90 }),
    body('lng').optional({ nullable: true }).isFloat({ min: -180, max: 180 }),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
    try {
      const title = req.body.title.trim();
      const bodyText = (req.body.body || '').trim();
      const truthy = (v) => v === true || v === 'true';
      const legacy = truthy(req.body.withMedia);
      const withVideo = false; // video generation removed — dreams are image-only now
      // A video needs a poster image, so video implies image.
      const withImage = withVideo || legacy || truthy(req.body.withImage);
      const withMedia = withImage; // any AI visual triggers the generation path
      // Default to public unless the user explicitly chose private (save to profile).
      const wantPublic = req.body.isPublic === undefined ? true : (req.body.isPublic === true || req.body.isPublic === 'true');
      const isAnonymous = truthy(req.body.anonymous);
      // Optional dream-map location (validated above; both or neither).
      // Anonymous dreams never store a location — a dot would de-anonymize.
      const hasLoc = req.body.lat != null && req.body.lat !== '' && req.body.lng != null && req.body.lng !== '' && !isAnonymous;
      const dreamLat = hasLoc ? coarsen(req.body.lat) : null;
      const dreamLng = hasLoc ? coarsen(req.body.lng) : null;
      const promptText = `${title}. ${bodyText}`.trim();

      // Safety check on title+body — private posts skip the public-feed requirement
      const moderation = await isTextSafe(promptText);
      // checked: true because a text-only post has no image to classify — it is
      // overwritten below the moment one is generated.
      let imageModeration = { safe: true, reason: '', checked: true }; // set after image generation
      let isPublic = wantPublic && moderation.safe;

      let imageUrl = null, imageUrls = [], cloudinaryIds = [], analysis = {};
      let coinJob = null; // { jobId, action } — set only when coins were actually debited
      let usageClaimed = false; // a slot was taken from today's AI allowance
      if (withMedia) {
        const action = withVideo ? 'spend_generation_video' : 'spend_generation_image';

        // Every generation — paid or free — takes one slot from the user's daily
        // AI allowance. Claimed ATOMICALLY (an upsert with a guarded increment)
        // so two simultaneous requests can't both pass a check-then-act and each
        // take the last slot. The returned count is this generation's position in
        // the day, which is also what decides whether it falls inside the free
        // allowance — so the cap and the quota are read from one number and can
        // never disagree.
        // The `WHERE $2 > 0` on the insert is load-bearing: the DO UPDATE guard
        // only runs on conflict, so without it the very first generation of the
        // day would always be admitted — even for a user whose limit is 0.
        const slot = await claimAiSlot(req.user.id);
        if (!slot.ok) {
          return res.status(429).json({ error: slot.error, dailyLimit: slot.dailyLimit, dailyRemaining: 0 });
        }
        usageClaimed = true;

        // Free allowance covers the first N image generations of the day (0 = AI
        // strictly requires coins). Video is never free.
        const isFree = await isFreeGeneration(slot.nthToday, withVideo ? 'video' : 'image');

        // Charge coins only when it's not covered by the free quota.
        if (!isFree) {
          const jobId = crypto.randomUUID();
          try {
            const spent = await spendCoins({ userId: req.user.id, action, txType: 'spend_generation',
              referenceId: jobId, metadata: { kind: withVideo ? 'video' : 'image' } });
            // Remember the ACTUAL debited cost — refunds must return exactly what was
            // taken, not whatever the price happens to be later (admin can edit prices).
            coinJob = { jobId, action, cost: spent.cost };
          } catch (e) {
            // Couldn't charge, so nothing was generated — hand the daily slot back
            // rather than burning the user's allowance on a failed attempt.
            await releaseAiSlot(req.user.id);
            usageClaimed = false;
            if (e instanceof CoinError && e.code === 'INSUFFICIENT') {
              const cost = await getPrice(action);
              return res.status(402).json({ error: 'Not enough coins for AI generation.', needed: cost, action });
            }
            if (e instanceof CoinError) return res.status(503).json({ error: 'AI generation is temporarily unavailable.' });
            throw e;
          }
        }
        try {
          analysis = await analyzeDream(promptText).catch(() => ({}));
          const buffers = await generateDreamImage({ ...analysis, transcript: promptText });
          // Vision-moderate the generated image before it can go public (the text
          // prompt was already checked; this scans the actual pixels).
          imageModeration = buffers[0] ? await isImageSafe(buffers[0]) : { safe: true, reason: '', checked: true };
          if (!imageModeration.safe) isPublic = false; // keep it private; flag below
          const uploaded = await uploadImages(buffers);
          imageUrls = uploaded.map((r) => r.url);
          cloudinaryIds = uploaded.map((r) => r.publicId);
          imageUrl = imageUrls[0] || null;
          if (!imageUrl) throw new Error('no image produced');
        } catch (genErr) {
          // Nothing was produced, so the user should be left exactly as they
          // started: coins back, and the daily slot handed back too.
          if (coinJob?.cost) {
            // Refund the exact amount that was debited for this job.
            await refund({ userId: req.user.id, amount: coinJob.cost, referenceId: coinJob.jobId, metadata: { reason: 'generation_failed' } }).catch(() => {});
          }
          if (usageClaimed) await releaseAiSlot(req.user.id);
          return res.status(502).json({ error: coinJob ? 'Dream visual generation failed — your coins were refunded.' : 'Dream visual generation failed. Please try again.' });
        }
      }

      // Text-only dreams still get AI analysis so their feed cards carry a real
      // mood + symbols, and so they join dream-matching and symbol search like
      // image dreams do. (Media posts already analysed above to build the image
      // prompt; this fills the gap for the text-only path.) Best-effort — a Groq
      // hiccup falls back to the neutral defaults in the INSERT below.
      if (!withMedia) {
        analysis = await analyzeDream(promptText).catch(() => ({}));
      }

      const { rows } = await pool.query(
        `INSERT INTO dreams
           (id, user_id, transcript, image_url, image_urls, cloudinary_ids,
            symbols, emotions, themes, mood, title, language, is_public, is_anonymous, score, comment_count, lat, lng,
            moderation_checked)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'english', $11, $12, 0, 0, $13, $14, $15)
         RETURNING *`,
        [
          req.user.id, bodyText || title, imageUrl,
          JSON.stringify(imageUrls), JSON.stringify(cloudinaryIds),
          analysis.symbols || [], analysis.emotions || [], analysis.themes || [],
          analysis.mood || 'mysterious', title.substring(0, 100), isPublic, isAnonymous,
          dreamLat, dreamLng,
          // True only when every applicable classifier answered — text passing
          // while the image classifier fell over still means unreviewed pixels.
          moderation.checked === true && imageModeration.checked === true,
        ]
      );
      const dream = rows[0];

      if (!moderation.safe || !imageModeration.safe) {
        const reason = !imageModeration.safe
          ? `auto-moderation (image): ${imageModeration.reason || 'flagged'}`
          : `auto-moderation: ${moderation.reason || 'flagged'}`;
        pool.query(`INSERT INTO reports (reporter_id, dream_id, reported_user_id, reason) VALUES ($1,$2,$1,$3)`,
          [req.user.id, dream.id, reason]).catch(() => {});
      }
      // Embed for feed ranking + matching, THEN match (background, degrades
      // quietly). Order matters: matching is semantic — it compares embeddings —
      // so running it first would find no vector and quietly fall back to
      // symbol overlap. The response doesn't wait for either.
      (async () => {
        const vec = await embedText(dreamEmbeddingText(dream));
        if (vec) await pool.query('UPDATE dreams SET embedding = $1::vector WHERE id = $2', [toVectorLiteral(vec), dream.id]);
        if (isPublic) await runDreamMatching(dream.id, dream.symbols);
      })().catch(() => {});

      // Recording a dream is what a streak counts, so it happens here on the
      // MAIN create path. This was missing entirely: the streak only ever
      // incremented on the legacy /api/dreams route, so no one using the app
      // had ever got past 1.
      const streak = await bumpStreak(pool, req.user.id);

      // Drop a dot on the globe for anyone watching the map right now. Fire and
      // forget — it re-checks visibility itself and never blocks the response.
      broadcastDreamPin(dream.id).catch(() => {});

      // `streak` rides along so the composer can celebrate immediately instead
      // of waiting for the profile to be refetched. null when the bump failed —
      // clients must treat it as "unknown", never as zero.
      res.status(201).json({ post: shapePost({ ...dream, username: req.user.username, my_vote: 0 }), moderated: !moderation.safe || !imageModeration.safe, streak });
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
      title: type === 'like' ? 'New upvote' : type === 'share' ? 'Dream shared' : 'New comment',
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

// ── POST /api/posts/:id/share — record a share (deduped per user) ────────────
// Fire-and-forget from the client after the native share sheet is used. Feeds
// the bi-monthly Top-Dreams engagement ranking. share_count is kept = COUNT(*)
// of dream_shares rows (same denormalisation pattern as like_count).
router.post('/:id/share', authenticateToken, param('id').isUUID(), async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid id' });
  try {
    const ins = await pool.query(
      'INSERT INTO dream_shares (user_id, dream_id) VALUES ($1, $2) ON CONFLICT (user_id, dream_id) DO NOTHING RETURNING 1',
      [req.user.id, req.params.id]
    );
    const c = await pool.query(
      `UPDATE dreams SET share_count = (SELECT COUNT(*) FROM dream_shares WHERE dream_id = $1)
       WHERE id = $1 RETURNING share_count, user_id, title`,
      [req.params.id]
    );
    // Notify the owner on a NEW share (deduped, never self-notify).
    if (ins.rows.length && c.rows[0]) {
      notifyActivity({
        ownerId: c.rows[0].user_id, actorId: req.user.id, type: 'share', dreamId: req.params.id,
        message: `Someone shared "${c.rows[0].title || 'your dream'}"`, dedupe: true,
      });
    }
    res.json({ shares: Number(c.rows[0]?.share_count || 0) });
  } catch (err) { next(err); }
});

// ── POST /api/posts/:id/save — toggle bookmark. Returns { saved } ────────────
router.post('/:id/save', authenticateToken, param('id').isUUID(), async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid id' });
  try {
    const del = await pool.query(
      'DELETE FROM saved_posts WHERE user_id = $1 AND dream_id = $2', [req.user.id, req.params.id]
    );
    if (del.rowCount > 0) return res.json({ saved: false }); // was saved → unsaved
    await pool.query(
      'INSERT INTO saved_posts (user_id, dream_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [req.user.id, req.params.id]
    );
    res.json({ saved: true });
  } catch (err) { next(err); }
});

// ── GET /api/posts/:id/comments — flat list (client builds the tree) ─────────
router.get('/:id/comments', optionalAuth, param('id').isUUID(), async (req, res, next) => {
  try {
    const uid = req.user?.id || null;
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
      [uid, req.params.id]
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

// ── DELETE /api/posts/comments/:id — remove a comment ────────────────────────
// The comment's author can delete it, and so can the owner of the dream it sits
// on (your dream, your thread). Replies cascade via comments.parent_comment_id,
// so the count is recomputed rather than decremented — deleting a thread of
// four would otherwise leave comment_count three too high forever.
router.delete('/comments/:id', authenticateToken, param('id').isUUID(), async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid comment id' });
  try {
    const c = (await pool.query(
      `SELECT c.id, c.user_id, c.dream_id, d.user_id AS dream_owner
         FROM comments c JOIN dreams d ON d.id = c.dream_id
        WHERE c.id = $1`,
      [req.params.id]
    )).rows[0];
    if (!c) return res.status(404).json({ error: 'Comment not found' });
    if (c.user_id !== req.user.id && c.dream_owner !== req.user.id) {
      return res.status(403).json({ error: 'You can only delete your own comments.' });
    }

    await pool.query('DELETE FROM comments WHERE id = $1', [req.params.id]);
    const { rows } = await pool.query(
      `UPDATE dreams SET comment_count = (SELECT COUNT(*) FROM comments WHERE dream_id = $1)
        WHERE id = $1 RETURNING comment_count`,
      [c.dream_id]
    );
    res.json({ deleted: true, commentCount: rows[0]?.comment_count ?? 0 });
  } catch (err) { next(err); }
});

module.exports = router;
