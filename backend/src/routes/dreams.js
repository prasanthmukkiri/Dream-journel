const express = require('express');
const router = express.Router();
const { body, param, validationResult } = require('express-validator');
const pool = require('../config/database');
const redis = require('../config/redis');
const { authenticateToken, optionalAuth } = require('../middleware/auth');
const { dreamCreateLimiter, aiGenerateLimiter } = require('../middleware/rateLimiter');
const { claimAiSlot, releaseAiSlot, isFreeGeneration } = require('../services/aiQuota');
const { transcribeAudio, analyzeDream, generateDreamImage } = require('../services/aiService');
const { uploadAudio, uploadImages } = require('../services/cloudinaryService');
const { purgeDream } = require('../services/purgeService');
const { runDreamMatching } = require('../services/matchingService');
const { coarsen } = require('../utils/coarseLocation');
const { broadcastDreamPin } = require('../services/mapBroadcast');
const { spendCoins, refund, getPrice, CoinError } = require('../services/coinService');
const crypto = require('crypto');
const { embedText, dreamEmbeddingText, toVectorLiteral } = require('../services/embeddingService');
const { recomputeTasteVector } = require('../services/tasteService');
const { buildForYouPage } = require('../services/forYouService');
const { getBlockedIds } = require('../services/moderation');
const { maskAnonymousRow } = require('../utils/postShape');
const { maybeCreateConnection } = require('../services/connectionService');
const { isTextSafe, isImageSafe } = require('../services/moderationAI');
const feedConfig = require('../config/feedConfig');
const logger = require('../config/logger');

router.post(
  '/create',
  authenticateToken,
  dreamCreateLimiter,
  [
    body('audio').optional().isString(),
    body('text').optional().trim().isLength({ min: 10, max: 3000 }).withMessage('Text must be 10–3000 characters'),
    body('language').optional().trim().escape().isLength({ max: 20 }),
    body('isPublic').optional().isBoolean(),
    body('lat').optional({ nullable: true }).isFloat({ min: -90, max: 90 }),
    body('lng').optional({ nullable: true }).isFloat({ min: -180, max: 180 }),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const { audio, text, language = 'hindi', isPublic = false } = req.body;
      // Coarsened here so the precise fix is never stored (see coarseLocation).
      const lat = coarsen(req.body.lat);
      const lng = coarsen(req.body.lng);

      if (!audio && !text) {
        return res.status(400).json({ error: 'Either audio recording or text description is required' });
      }

      // NOTE: AI generation is paid in coins (debited just before generation, below) —
      // the old free daily-limit gate has been removed so this endpoint can't bypass coins.

      let transcript;
      let audioUrl = null;

      if (text) {
        // Text mode — skip transcription
        transcript = text.trim();
        logger.info('Processing text dream', { userId: req.user.id, length: transcript.length });
      } else {
        // Voice mode — transcribe audio
        const audioBuffer = Buffer.from(audio, 'base64');
        if (audioBuffer.length > 10 * 1024 * 1024) {
          return res.status(400).json({ error: 'Audio file too large (max 10MB)' });
        }
        logger.info('Processing voice dream', { userId: req.user.id, size: audioBuffer.length });
        const [audioUpload, transcript2] = await Promise.all([
          uploadAudio(audioBuffer),
          transcribeAudio(audioBuffer),
        ]);
        audioUrl = audioUpload;
        transcript = transcript2;
        if (!transcript || transcript.trim().length === 0) {
          return res.status(422).json({ error: 'Could not transcribe audio. Please try again.' });
        }
      }

      // Analyse + safety-check in parallel. Unsafe dreams are kept private (held for review).
      const [analysis, moderation] = await Promise.all([analyzeDream(transcript), isTextSafe(transcript)]);
      const effectivePublic = isPublic && moderation.safe;

      // Coins pay for AI generation (image only — video generation was removed).
      const coinAction = 'spend_generation_image';
      const coinJobId = crypto.randomUUID();
      try {
        await spendCoins({ userId: req.user.id, action: coinAction, txType: 'spend_generation',
          referenceId: coinJobId, metadata: { kind: 'image', legacy: true } });
      } catch (e) {
        if (e instanceof CoinError && e.code === 'INSUFFICIENT') {
          const cost = await getPrice(coinAction);
          return res.status(402).json({ error: 'Not enough coins for AI generation.', needed: cost });
        }
        if (e instanceof CoinError) return res.status(503).json({ error: 'AI generation is temporarily unavailable.' });
        throw e;
      }

      let imageBuffers, imageResults, imageUrls, cloudinaryIds;
      try {
        imageBuffers = await generateDreamImage({ ...analysis, transcript });
        imageResults = await uploadImages(imageBuffers); // [{ url, publicId }, ...]
        imageUrls = imageResults.map(r => r.url);
        cloudinaryIds = imageResults.map(r => r.publicId);
        if (!imageUrls[0]) throw new Error('no image produced');
      } catch (genErr) {
        const cost = await getPrice(coinAction);
        if (cost) await refund({ userId: req.user.id, amount: cost, referenceId: coinJobId, metadata: { reason: 'generation_failed' } }).catch(() => {});
        return res.status(502).json({ error: 'Dream visual generation failed — your coins were refunded.' });
      }
      const imageUrl = imageUrls[0];

      // Vision-moderate the ACTUAL generated pixels before it can go public — the
      // text prompt passing isTextSafe doesn't guarantee the image is safe. A
      // crafted prompt can still yield harmful imagery, so an unsafe image is
      // forced private regardless of what the user requested. (Matches /api/posts.)
      // Keep the whole verdict, not just .safe — `checked` says whether a
      // classifier actually looked, and a rejected promise means it did not.
      const imageMod = imageBuffers[0]
        ? await isImageSafe(imageBuffers[0]).catch(() => ({ safe: true, reason: '', checked: false }))
        : { safe: true, reason: '', checked: true };
      const publiclyVisible = effectivePublic && imageMod.safe;

      // True only when EVERY applicable classifier answered. Text passing while
      // the image classifier fell over still means unreviewed pixels published.
      const moderationChecked = moderation.checked === true && imageMod.checked === true;

      // audioUrl is now { url, publicId } if voice mode
      const audioUrlStr = audioUrl ? audioUrl.url : null;
      const audioPublicId = audioUrl ? audioUrl.publicId : null;

      const dreamResult = await pool.query(
        `INSERT INTO dreams
          (id, user_id, transcript, image_url, image_urls, cloudinary_ids, audio_url, audio_public_id,
           symbols, emotions, themes, mood, title, language, is_public, moderation_checked)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         RETURNING *`,
        [
          req.user.id,
          transcript,
          imageUrl,
          JSON.stringify(imageUrls),
          JSON.stringify(cloudinaryIds),
          audioUrlStr,
          audioPublicId,
          analysis.symbols || [],
          analysis.emotions || [],
          analysis.themes || [],
          analysis.mood || 'mysterious',
          (analysis.title || 'Untitled Dream').substring(0, 100),
          language,
          publiclyVisible,
          moderationChecked,
        ]
      );

      const dream = dreamResult.rows[0];

      // If moderation held it, log it to the review queue (don't block creation).
      if (!moderation.safe) {
        pool.query(
          `INSERT INTO reports (reporter_id, dream_id, reported_user_id, reason)
           VALUES ($1, $2, $1, $3)`,
          [req.user.id, dream.id, `auto-moderation: ${moderation.reason || 'flagged'}`]
        ).catch(() => {});
      }

      await pool.query(
        `UPDATE users SET dream_streak = CASE
          WHEN last_dream_date = CURRENT_DATE - INTERVAL '1 day' THEN dream_streak + 1
          WHEN last_dream_date = CURRENT_DATE THEN dream_streak
          ELSE 1
         END,
         last_dream_date = CURRENT_DATE
         WHERE id = $1`,
        [req.user.id]
      );

      runDreamMatching(dream.id, dream.symbols).catch(() => {});

      // Store map coordinates if provided (guarded — column added by migrate_map.js)
      if (lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)) {
        pool.query('UPDATE dreams SET lat = $1, lng = $2 WHERE id = $3', [lat, lng, dream.id])
          .then(() => {
            dream.lat = lat; dream.lng = lng;
            // Only once the coordinates are actually stored — the broadcast reads
            // the row back, so firing earlier would find no location and skip it.
            return broadcastDreamPin(dream.id);
          })
          .catch((e) => logger.warn('Dream location skipped', { error: e.message }));
      }


      // Embed the dream → taste vector → ≥90% connection check (background).
      // Degrades quietly if GEMINI_API_KEY / pgvector columns aren't ready.
      (async () => {
        const vec = await embedText(dreamEmbeddingText(dream));
        if (!vec) return;
        await pool.query('UPDATE dreams SET embedding = $1::vector WHERE id = $2', [toVectorLiteral(vec), dream.id]);
        await recomputeTasteVector(req.user.id, pool);
        await maybeCreateConnection({ dreamId: dream.id, userId: req.user.id, embedding: vec, pool });
      })().catch((e) => logger.warn('Dream embedding skipped', { error: e.message }));

      redis.del(`feed:${req.user.id}:1`).catch(() => {});

      res.status(201).json({ dream, moderated: !moderation.safe });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/dreams/transcribe — voice → text only (no AI generation). Used by
// the Record flow so the user can review/edit before adding visuals.
router.post('/transcribe', authenticateToken, body('audio').isString(), body('mimeType').optional().isString(), async (req, res, next) => {
  try {
    const audioBuffer = Buffer.from(req.body.audio || '', 'base64');
    if (!audioBuffer.length) return res.status(400).json({ error: 'No audio provided' });
    if (audioBuffer.length > 10 * 1024 * 1024) return res.status(400).json({ error: 'Audio too large (max 10MB)' });
    // Web records webm/opus; native records m4a. Pass the real type so Groq decodes it.
    const transcript = await transcribeAudio(audioBuffer, req.body.mimeType);
    if (!transcript || !transcript.trim()) return res.status(422).json({ error: 'Could not transcribe audio. Please try again.' });
    res.json({ transcript: transcript.trim() });
  } catch (err) { next(err); }
});

router.get('/feed', authenticateToken, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = 20;
    const offset = (page - 1) * limit;

    // Note: blocked-user exclusion means we skip the shared cache for this user.
    const blocked = await getBlockedIds(req.user.id, pool);
    const cacheKey = `feed:${req.user.id}:${page}`;
    if (blocked.length === 0) {
      const cached = await redis.get(cacheKey).catch(() => null);
      if (cached) return res.json(cached);
    }

    const { rows } = await pool.query(
      `SELECT d.*, u.username, u.avatar_url,
              COALESCE(l.liked, false) AS liked_by_me,
              COALESCE(c.comment_count, 0) AS comment_count
       FROM dreams d
       JOIN users u ON d.user_id = u.id
       LEFT JOIN LATERAL (
         SELECT true AS liked FROM likes
         WHERE dream_id = d.id AND user_id = $1
       ) l ON true
       LEFT JOIN LATERAL (
         SELECT COUNT(*) AS comment_count FROM comments
         WHERE dream_id = d.id
       ) c ON true
       WHERE d.is_public = true
         AND u.show_in_feed = true
         AND d.user_id <> ALL($4::uuid[])
       ORDER BY d.created_at DESC
       LIMIT $2 OFFSET $3`,
      [req.user.id, limit, offset, blocked]
    );

    // Masked BEFORE caching — an unmasked row written to Redis would keep
    // leaking for the full 5 minutes even after this request returned.
    const response = { dreams: rows.map(maskAnonymousRow), page, hasMore: rows.length === limit };
    if (blocked.length === 0) redis.set(cacheKey, response, { ex: 300 }).catch(() => {});

    res.json(response);
  } catch (err) {
    next(err);
  }
});

// ── PHASE 1 — Following feed ────────────────────────────────────────────────
// Reverse-chronological dreams from accounts the viewer follows.
// Processed (image ready) + public only, never the viewer's own, cursor-paginated.
router.get('/following', authenticateToken, async (req, res, next) => {
  try {
    const pageSize = feedConfig.following.pageSize;
    const reqLimit = parseInt(req.query.limit, 10);
    const limit = Math.min(pageSize, Number.isFinite(reqLimit) && reqLimit > 0 ? reqLimit : pageSize);
    const cursor = req.query.cursor; // ISO timestamp of the last item seen

    const blocked = await getBlockedIds(req.user.id, pool);
    const params = [req.user.id, blocked];
    let cursorClause = '';
    if (cursor) {
      params.push(cursor);
      cursorClause = `AND d.created_at < $${params.length}`;
    }
    params.push(limit + 1); // fetch one extra to compute hasMore

    const { rows } = await pool.query(
      `SELECT d.*, u.username, u.avatar_url,
              COALESCE(l.liked, false) AS liked_by_me,
              COALESCE(c.comment_count, 0) AS comment_count
       FROM dreams d
       JOIN users u ON d.user_id = u.id
       JOIN follows f ON f.following_id = d.user_id AND f.follower_id = $1
       LEFT JOIN LATERAL (
         SELECT true AS liked FROM likes WHERE dream_id = d.id AND user_id = $1
       ) l ON true
       LEFT JOIN LATERAL (
         SELECT COUNT(*) AS comment_count FROM comments WHERE dream_id = d.id
       ) c ON true
       WHERE d.is_public = true
         AND u.show_in_feed = true
         AND d.image_url IS NOT NULL        -- processed / ready only
         AND d.user_id <> $1                -- never the viewer's own dreams
         AND d.user_id <> ALL($2::uuid[])   -- exclude blocked users
         ${cursorClause}
       ORDER BY d.created_at DESC
       LIMIT $${params.length}`,
      params
    );

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = items.length ? items[items.length - 1].created_at : null;

    res.json({ dreams: items.map(maskAnonymousRow), nextCursor, hasMore });
  } catch (err) {
    next(err);
  }
});

// ── PHASE 2/3 — For You feed (personalised) ─────────────────────────────────
// Candidate generation → scoring → diversification → mark seen → page.
// Falls back to cold-start ranking for new users. Logic in forYouService.
router.get('/foryou', authenticateToken, async (req, res, next) => {
  try {
    const result = await buildForYouPage(req.user.id, pool);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// ── Live world map — public dreams from the last 24h with coordinates,
// plus the viewer's accepted-connection arcs. Returns empty pre-migration.
// optionalAuth: the world map is public. Guests see the same dots + match arcs;
// they just don't get the "mine" flag or their own private connection arcs.
router.get('/map', optionalAuth, async (req, res, next) => {
  try {
    const uid = req.user?.id || null;
    // Dots: public, located, non-anonymous dreams from the last 48 hours.
    const points = await pool.query(
      `SELECT d.id, d.lat, d.lng, d.mood, d.title, (d.emotions)[1] AS emotion, u.username,
              (d.user_id = $1) AS mine
       FROM dreams d JOIN users u ON u.id = d.user_id
       WHERE d.is_public = true AND d.lat IS NOT NULL
         AND d.is_anonymous = false
         AND u.public_profile = true
         AND d.created_at > NOW() - INTERVAL '48 hours'
       ORDER BY d.created_at DESC
       LIMIT 1000`,
      [uid]
    );
    // Lightning: every DREAM MATCH whose two dreams are both public + located
    // (the "two dreams matched → dots connect" effect), plus the viewer's own
    // accepted connections.
    const [matchArcs, connArcs] = await Promise.all([
      pool.query(
        // An arc lasts 48 hours, just like the dots: both dreams must be within
        // the same 48-hour window, so an arc fades out when its dreams do
        // instead of lingering on the map forever.
        `SELECT da.lat AS s_lat, da.lng AS s_lng, db.lat AS e_lat, db.lng AS e_lng
         FROM dream_matches dm
         JOIN dreams da ON da.id = dm.dream_id_1
         JOIN dreams db ON db.id = dm.dream_id_2
         WHERE da.lat IS NOT NULL AND db.lat IS NOT NULL
           AND da.is_public = true AND db.is_public = true
           AND da.is_anonymous = false AND db.is_anonymous = false
           AND da.created_at > NOW() - INTERVAL '48 hours'
           AND db.created_at > NOW() - INTERVAL '48 hours'
         ORDER BY dm.similarity_score DESC
         LIMIT 300`
      ).catch(() => ({ rows: [] })),
      pool.query(
        // Same 48-hour window — the connection relationship persists (chat etc.),
        // but its map arc only shows while both dreams are recent, so no line
        // lingers over dots that have already aged off the map.
        `SELECT da.lat AS s_lat, da.lng AS s_lng, db.lat AS e_lat, db.lng AS e_lng
         FROM connections c
         JOIN dreams da ON da.id = c.dream_a
         JOIN dreams db ON db.id = c.dream_b
         WHERE c.status = 'accepted' AND (c.user_a = $1 OR c.user_b = $1)
           AND da.lat IS NOT NULL AND db.lat IS NOT NULL
           AND da.created_at > NOW() - INTERVAL '48 hours'
           AND db.created_at > NOW() - INTERVAL '48 hours'`,
        [uid]
      ).catch(() => ({ rows: [] })),
    ]);
    // De-dup identical arcs (a match pair may also be a connection).
    const seen = new Set();
    const arcs = [...matchArcs.rows, ...connArcs.rows].filter((a) => {
      const k = [a.s_lat, a.s_lng, a.e_lat, a.e_lng].map((n) => Number(n).toFixed(4)).join('|');
      if (seen.has(k)) return false;
      seen.add(k); return true;
    });
    res.json({ dreams: points.rows, arcs });
  } catch (_) {
    res.json({ dreams: [], arcs: [] }); // pre-migration / no data → let the client fall back
  }
});

router.get('/matches', authenticateToken, async (req, res, next) => {
  try {
    // Anonymous dreams are excluded from BOTH directions of the union.
    //
    // This endpoint hands the client matched_user_id / matched_username /
    // matched_avatar and both clients build a "Message @username" button from
    // them, so a match involving an anonymous dream named its author on the one
    // screen the rest of the codebase works hardest to protect (see
    // utils/postShape.js: "Anonymous posts never expose the author's id, name,
    // or avatar to anyone", and matchingService.js, which already stores a NULL
    // actor for anonymous match notifications).
    //
    // Excluding rather than masking is deliberate. Masking would mean a null
    // matched_user_id, which the clients group and dedupe on — web collapses
    // every anonymous match into a single bucket — and it would still leave a
    // DM affordance pointing at someone who chose not to be named. Fixing that
    // properly needs UI on both platforms; excluding here protects every
    // already-installed build the moment this deploys.
    //
    // Note which side is filtered: d1 is always the viewer's own dream, so it
    // is the OTHER dream's anonymity that matters, and it flips between the two
    // halves of the union.
    const { rows } = await pool.query(
      `SELECT dm.similarity_score, dm.matched_symbols,
              d2.id AS matched_dream_id, d2.image_url AS matched_image_url,
              d2.title AS matched_title, d2.created_at AS matched_at,
              u2.id AS matched_user_id, u2.username AS matched_username, u2.avatar_url AS matched_avatar,
              d1.id AS my_dream_id, d1.image_url AS my_image_url, d1.title AS my_title
       FROM dream_matches dm
       JOIN dreams d1 ON dm.dream_id_1 = d1.id
       JOIN dreams d2 ON dm.dream_id_2 = d2.id
       JOIN users u2 ON d2.user_id = u2.id
       WHERE d1.user_id = $1 AND d2.is_public = true AND d2.is_anonymous = false
       UNION
       SELECT dm.similarity_score, dm.matched_symbols,
              d1.id, d1.image_url, d1.title, d1.created_at,
              u1.id, u1.username, u1.avatar_url,
              d2.id, d2.image_url, d2.title
       FROM dream_matches dm
       JOIN dreams d1 ON dm.dream_id_1 = d1.id
       JOIN dreams d2 ON dm.dream_id_2 = d2.id
       JOIN users u1 ON d1.user_id = u1.id
       WHERE d2.user_id = $1 AND d1.is_public = true AND d1.is_anonymous = false
       ORDER BY similarity_score DESC
       LIMIT 10`,
      [req.user.id]
    );

    res.json({ matches: rows });
  } catch (err) {
    next(err);
  }
});

router.get('/worldmap', async (req, res, next) => {
  try {
    const cacheKey = 'worldmap';
    const cached = await redis.get(cacheKey).catch(() => null);
    if (cached) return res.json(cached);

    const { rows } = await pool.query(
      `SELECT language AS region, COUNT(*) AS count
       FROM dreams
       WHERE is_public = true AND created_at > NOW() - INTERVAL '24 hours'
       GROUP BY language`
    );

    const response = { regions: rows, updatedAt: new Date().toISOString() };
    redis.set(cacheKey, response, { ex: 600 }).catch(() => {});

    res.json(response);
  } catch (err) {
    next(err);
  }
});

// POST /api/dreams/:id/publish — make a private draft public (after the review
// step). Accepts the final visibility chosen on the review screen: anonymous
// and an optional Dream Map location. Used by both web and mobile.
router.post('/:id/publish', authenticateToken, param('id').isUUID(),
  [
    body('anonymous').optional().isBoolean(),
    body('lat').optional({ nullable: true }).isFloat({ min: -90, max: 90 }),
    body('lng').optional({ nullable: true }).isFloat({ min: -180, max: 180 }),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid input' });
    try {
      const owned = await pool.query('SELECT transcript, user_id, is_public, symbols FROM dreams WHERE id = $1', [req.params.id]);
      const d = owned.rows[0];
      if (!d) return res.status(404).json({ error: 'Dream not found' });
      if (d.user_id !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
      if (d.is_public) return res.json({ published: true, id: req.params.id }); // idempotent

      // Safety check before it goes public.
      const mod = await isTextSafe(d.transcript);
      if (!mod.safe) {
        pool.query(
          `INSERT INTO reports (reporter_id, dream_id, reported_user_id, reason) VALUES ($1, $2, $1, $3)`,
          [req.user.id, req.params.id, `auto-moderation: ${mod.reason || 'flagged'}`]
        ).catch(() => {});
        return res.status(403).json({ error: 'This dream was held for review and can’t be made public yet.' });
      }

      // Anonymous dreams never carry a location (a map dot would de-anonymize).
      const anon = req.body.anonymous === true || req.body.anonymous === 'true';
      const hasLoc = !anon && req.body.lat != null && req.body.lat !== '' && req.body.lng != null && req.body.lng !== '';
      const lat = hasLoc ? coarsen(req.body.lat) : null;
      const lng = hasLoc ? coarsen(req.body.lng) : null;
      await pool.query(
        'UPDATE dreams SET is_public = true, is_anonymous = $2, lat = $3, lng = $4 WHERE id = $1 AND user_id = $5',
        [req.params.id, anon, lat, lng, req.user.id]
      );
      // Matching only runs once a dream is public. No symbol minimum — matching
      // is semantic now, so a dream with few (or no) symbols can still match.
      runDreamMatching(req.params.id, d.symbols).catch(() => {});
      res.json({ published: true, id: req.params.id });
    } catch (err) { next(err); }
  }
);

// ── PUT /api/dreams/:id — edit your own dream ────────────────────────────────
// Title and description are editable by the author. The AI visual can also be
// regenerated, and it costs exactly what generating one in the composer costs —
// same price lookup, same debit, same refund-on-failure, same image moderation.
// Editing must not become a cheaper back door to a generation.
router.put('/:id', authenticateToken, aiGenerateLimiter, param('id').isUUID(),
  [
    body('title').optional().trim().isLength({ min: 1, max: 100 }),
    body('body').optional().trim().isLength({ max: 10000 }),
    body('regenerateImage').optional().isBoolean(),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid input' });
    try {
      const owned = (await pool.query(
        'SELECT user_id, title, transcript, is_public, image_url, symbols FROM dreams WHERE id = $1',
        [req.params.id]
      )).rows[0];
      if (!owned) return res.status(404).json({ error: 'Dream not found' });
      if (owned.user_id !== req.user.id) return res.status(403).json({ error: 'Forbidden' });

      const editsText = req.body.title !== undefined || req.body.body !== undefined;
      const regenerate = req.body.regenerateImage === true || req.body.regenerateImage === 'true';
      if (!editsText && !regenerate) return res.status(400).json({ error: 'Nothing to update' });

      const title = req.body.title !== undefined ? req.body.title : owned.title;
      const transcript = req.body.body !== undefined ? req.body.body : owned.transcript;

      // An edit to a public dream passes the same safety check the composer
      // applies — otherwise editing is a way to publish anything after approval.
      if (owned.is_public && editsText) {
        const mod = await isTextSafe(`${title}\n${transcript || ''}`);
        if (!mod.safe) return res.status(403).json({ error: 'That edit can’t be published — it was held for review.' });
      }

      let imageUrl = owned.image_url;
      if (regenerate) {
        const action = 'image';
        const jobId = crypto.randomUUID();
        let coinJob = null;

        // Regenerating is a generation like any other: it claims a slot against
        // the same daily cap and honours the same free allowance as the
        // composer. Without this, editing repeatedly is an unmetered route to
        // the Stability budget, and a user with free generations left would be
        // charged for one the composer would have given them.
        const slot = await claimAiSlot(req.user.id);
        if (!slot.ok) return res.status(429).json({ error: slot.error, dailyLimit: slot.dailyLimit, dailyRemaining: 0 });
        let usageClaimed = true;

        if (!(await isFreeGeneration(slot.nthToday, 'image'))) {
          try {
            const spent = await spendCoins({
              userId: req.user.id, action, txType: 'spend_generation',
              referenceId: jobId, metadata: { kind: 'image', regenerate: true },
            });
            coinJob = { jobId, cost: spent.cost };
          } catch (e) {
            // Nothing was generated — hand the daily slot back rather than
            // burning the user's allowance on an attempt that never ran.
            await releaseAiSlot(req.user.id);
            usageClaimed = false;
            if (e instanceof CoinError && e.code === 'INSUFFICIENT') {
              return res.status(402).json({ error: 'Not enough coins to regenerate the visual.', needed: await getPrice(action), action });
            }
            if (e instanceof CoinError) return res.status(503).json({ error: 'AI generation is temporarily unavailable.' });
            throw e;
          }
        }
        try {
          const analysis = await analyzeDream(transcript || title).catch(() => ({}));
          const buffers = await generateDreamImage({ ...analysis, transcript: transcript || title });
          const mod = buffers[0] ? await isImageSafe(buffers[0]) : { safe: true };
          if (!mod.safe) throw new Error('image failed moderation');
          const uploaded = await uploadImages(buffers);
          if (!uploaded[0]?.url) throw new Error('no image produced');
          imageUrl = uploaded[0].url;
        } catch (_) {
          // Nothing was produced — put the user back exactly where they started:
          // coins returned, and the daily slot handed back too.
          if (coinJob?.cost) {
            await refund({
              userId: req.user.id, amount: coinJob.cost, referenceId: coinJob.jobId,
              metadata: { reason: 'regenerate_failed' },
            }).catch(() => {});
          }
          if (usageClaimed) await releaseAiSlot(req.user.id);
          return res.status(502).json({
            error: coinJob
              ? 'Could not regenerate the visual — your coins were refunded.'
              : 'Could not regenerate the visual. Please try again.',
          });
        }
      }

      const { rows } = await pool.query(
        `UPDATE dreams SET title = $2, transcript = $3, image_url = $4
          WHERE id = $1 AND user_id = $5
          RETURNING id, title, transcript, image_url, symbols, themes, mood, is_public`,
        [req.params.id, title, transcript, imageUrl, req.user.id]
      );
      const d = rows[0];

      // The text changed, so the embedding behind feed ranking and matching is
      // stale. Re-embed, then re-match (background — the response doesn't wait).
      if (editsText) {
        (async () => {
          const vec = await embedText(dreamEmbeddingText(d));
          if (vec) await pool.query('UPDATE dreams SET embedding = $1::vector WHERE id = $2', [toVectorLiteral(vec), d.id]);
          if (d.is_public) await runDreamMatching(d.id, d.symbols);
        })().catch(() => {});
      }

      res.json({ dream: { id: d.id, title: d.title, body: d.transcript, image_url: d.image_url } });
    } catch (err) { next(err); }
  }
);

router.delete(
  '/:id',
  authenticateToken,
  param('id').isUUID().withMessage('Invalid dream ID'),
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

    try {
      const { rows } = await pool.query('SELECT user_id FROM dreams WHERE id = $1', [req.params.id]);
      if (rows.length === 0) return res.status(404).json({ error: 'Dream not found' });
      if (rows[0].user_id !== req.user.id) return res.status(403).json({ error: 'Forbidden' });

      // Removes the row (comments cascade), the polymorphic votes, and all
      // Cloudinary media (AI images, audio, video).
      await purgeDream(req.params.id);

      redis.del(`feed:${req.user.id}:1`).catch(() => {});
      redis.del(`feed:${req.user.id}:2`).catch(() => {});

      res.json({ message: 'Dream deleted' });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/like',
  authenticateToken,
  param('id').isUUID(),
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid dream ID' });

    try {
      const dreamId = req.params.id;
      const userId = req.user.id;

      const existing = await pool.query(
        'SELECT 1 FROM likes WHERE user_id = $1 AND dream_id = $2',
        [userId, dreamId]
      );

      if (existing.rows.length > 0) {
        await pool.query('DELETE FROM likes WHERE user_id = $1 AND dream_id = $2', [userId, dreamId]);
        await pool.query('UPDATE dreams SET like_count = GREATEST(0, like_count - 1) WHERE id = $1', [dreamId]);
        res.json({ liked: false });
      } else {
        await pool.query('INSERT INTO likes (user_id, dream_id) VALUES ($1, $2)', [userId, dreamId]);
        await pool.query('UPDATE dreams SET like_count = like_count + 1 WHERE id = $1', [dreamId]);
        // Notify dream owner (not self)
        const dream = await pool.query('SELECT user_id, title FROM dreams WHERE id = $1', [dreamId]);
        const actor = await pool.query('SELECT username FROM users WHERE id = $1', [userId]);
        if (dream.rows[0] && dream.rows[0].user_id !== userId) {
          pool.query(
            `INSERT INTO notifications (user_id, actor_id, type, dream_id, message) VALUES ($1,$2,'like',$3,$4)`,
            [dream.rows[0].user_id, userId, dreamId, `@${actor.rows[0]?.username} liked your dream "${dream.rows[0].title}"`]
          ).catch(() => {});
        }
        // A like is a strong "more like this" signal — fold it into the taste
        // vector so the For You feed steers toward what the viewer enjoys.
        recomputeTasteVector(userId, pool).catch(() => {});
        res.json({ liked: true });
      }
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/comment',
  authenticateToken,
  [
    param('id').isUUID(),
    body('content')
      .trim()
      .escape()
      .isLength({ min: 1, max: 500 })
      .withMessage('Comment must be 1-500 characters'),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });

    try {
      const { rows } = await pool.query(
        `INSERT INTO comments (id, dream_id, user_id, content)
         VALUES (gen_random_uuid(), $1, $2, $3)
         RETURNING id, content, created_at`,
        [req.params.id, req.user.id, req.body.content]
      );

      const user = await pool.query('SELECT username, avatar_url FROM users WHERE id = $1', [req.user.id]);

      // Notify dream owner (not self)
      const dream = await pool.query('SELECT user_id, title FROM dreams WHERE id = $1', [req.params.id]);
      if (dream.rows[0] && dream.rows[0].user_id !== req.user.id) {
        pool.query(
          `INSERT INTO notifications (user_id, actor_id, type, dream_id, message) VALUES ($1,$2,'comment',$3,$4)`,
          [dream.rows[0].user_id, req.user.id, req.params.id, `@${user.rows[0]?.username} commented on "${dream.rows[0].title}"`]
        ).catch(() => {});
      }

      res.status(201).json({
        comment: {
          ...rows[0],
          username: user.rows[0].username,
          avatarUrl: user.rows[0].avatar_url,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/dreams/:id/comments — thread for a dream
router.get('/:id/comments', authenticateToken, param('id').isUUID(), async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid dream ID' });
  try {
    const { rows } = await pool.query(
      `SELECT c.id, c.content, c.created_at, u.username, u.avatar_url
       FROM comments c JOIN users u ON u.id = c.user_id
       WHERE c.dream_id = $1
       ORDER BY c.created_at ASC
       LIMIT 200`,
      [req.params.id]
    );
    res.json({ comments: rows });
  } catch (err) { next(err); }
});

// ── PHASE 2 signals ─────────────────────────────────────────────────────────

// POST /api/dreams/:id/dreamt — toggle "dreamt this" (feeds taste vector + social)
router.post('/:id/dreamt', authenticateToken, param('id').isUUID(), async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid dream ID' });
  try {
    const dreamId = req.params.id, userId = req.user.id;
    const existing = await pool.query('SELECT 1 FROM dreamt_this WHERE user_id = $1 AND dream_id = $2', [userId, dreamId]);
    let dreamt;
    if (existing.rows.length) {
      await pool.query('DELETE FROM dreamt_this WHERE user_id = $1 AND dream_id = $2', [userId, dreamId]);
      await pool.query('UPDATE dreams SET dreamt_count = GREATEST(0, dreamt_count - 1) WHERE id = $1', [dreamId]);
      dreamt = false;
    } else {
      await pool.query('INSERT INTO dreamt_this (user_id, dream_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [userId, dreamId]);
      await pool.query('UPDATE dreams SET dreamt_count = dreamt_count + 1 WHERE id = $1', [dreamId]);
      dreamt = true;
    }
    const { rows } = await pool.query('SELECT dreamt_count FROM dreams WHERE id = $1', [dreamId]);
    recomputeTasteVector(userId, pool).catch(() => {});
    res.json({ dreamt, dreamt_count: rows[0]?.dreamt_count ?? 0 });
  } catch (err) { next(err); }
});

// POST /api/dreams/:id/play  { fraction: 0..1 } — listen progress; crossing the
// completion threshold counts as a real "play" (feeds taste vector + social)
router.post(
  '/:id/play',
  authenticateToken,
  [param('id').isUUID(), body('fraction').isFloat({ min: 0, max: 1 })],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid play payload' });
    try {
      const dreamId = req.params.id, userId = req.user.id;
      const fraction = parseFloat(req.body.fraction);
      const prev = await pool.query('SELECT completed FROM dream_plays WHERE user_id = $1 AND dream_id = $2', [userId, dreamId]);
      const wasCompleted = prev.rows[0]?.completed === true;
      const nowCompleted = wasCompleted || fraction >= feedConfig.playCompletionThreshold;

      await pool.query(
        `INSERT INTO dream_plays (user_id, dream_id, max_fraction, completed, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (user_id, dream_id) DO UPDATE
           SET max_fraction = GREATEST(dream_plays.max_fraction, EXCLUDED.max_fraction),
               completed     = dream_plays.completed OR EXCLUDED.completed,
               updated_at    = NOW()`,
        [userId, dreamId, fraction, nowCompleted]
      );

      if (!wasCompleted && nowCompleted) {
        await pool.query('UPDATE dreams SET play_count = play_count + 1 WHERE id = $1', [dreamId]);
        recomputeTasteVector(userId, pool).catch(() => {});
      }
      res.json({ completed: nowCompleted });
    } catch (err) { next(err); }
  }
);

// POST /api/dreams/:id/report  { reason } — flag a dream for moderation (UGC policy)
router.post(
  '/:id/report',
  authenticateToken,
  [param('id').isUUID(), body('reason').optional().trim().isLength({ max: 300 })],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid report' });
    try {
      const owner = await pool.query('SELECT user_id FROM dreams WHERE id = $1', [req.params.id]);
      if (owner.rows.length === 0) return res.status(404).json({ error: 'Dream not found' });
      await pool.query(
        `INSERT INTO reports (reporter_id, dream_id, reported_user_id, reason)
         VALUES ($1, $2, $3, $4)`,
        [req.user.id, req.params.id, owner.rows[0].user_id, req.body.reason || null]
      );
      res.status(201).json({ reported: true });
    } catch (err) { next(err); }
  }
);

// POST /api/dreams/comment/:commentId/report  { reason } — flag a comment
router.post(
  '/comment/:commentId/report',
  authenticateToken,
  [param('commentId').isUUID(), body('reason').optional().trim().isLength({ max: 300 })],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid report' });
    try {
      const c = await pool.query('SELECT user_id, dream_id FROM comments WHERE id = $1', [req.params.commentId]);
      if (c.rows.length === 0) return res.status(404).json({ error: 'Comment not found' });
      await pool.query(
        `INSERT INTO reports (reporter_id, dream_id, comment_id, reported_user_id, reason)
         VALUES ($1, $2, $3, $4, $5)`,
        [req.user.id, c.rows[0].dream_id, req.params.commentId, c.rows[0].user_id, req.body.reason || null]
      );
      res.status(201).json({ reported: true });
    } catch (err) { next(err); }
  }
);

// POST /api/dreams/seen  { ids: [uuid,...] } — record impressions so feeds never repeat
router.post('/seen', authenticateToken, body('ids').isArray({ max: 100 }), async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid ids' });
  try {
    const ids = (req.body.ids || []).filter(x => typeof x === 'string');
    if (!ids.length) return res.json({ ok: true, count: 0 });
    const values = ids.map((_, i) => `($1, $${i + 2})`).join(',');
    await pool.query(
      `INSERT INTO dream_impressions (user_id, dream_id) VALUES ${values}
       ON CONFLICT (user_id, dream_id) DO NOTHING`,
      [req.user.id, ...ids]
    );
    res.json({ ok: true, count: ids.length });
  } catch (err) { next(err); }
});

// GET /api/dreams/trending — the most common dream symbols, over the narrowest
// window that actually has something in it.
//
// This was hard-coded to 24 hours, which made "TRENDING DREAM THEMES" read
// "No trends yet" permanently: measured 2026-09-16, the last 24 hours and the
// last 7 days both contain ZERO public dreams. Same mistake as the matching
// window — a period sized for traffic the app does not have yet.
//
// Widening it to a fixed 90 days would fix the emptiness and break the word
// "trending". So try the tightest window first and fall back only as far as
// needed. Today that lands on 90 days (water 11x, city 9x, door 7x); as real
// volume arrives it tightens back to 24h on its own with no code change.
//
// A symbol seen once is not a trend, hence the >= 2 floor — otherwise a single
// dream's symbol list would fill the whole list and look like a pattern.
//
// Stop only when the list is FULL. Stopping at the first window with "enough"
// themes settled on 30 days and produced night/family/journey/sleep/travel, all
// seen twice — technically a trend, actually just the vocabulary of dreaming.
// One window wider gives water 11x, city 9x, door 7x, which is a real pattern
// worth showing. So widen until there are 10 to rank.
const TREND_WINDOWS_HOURS = [24, 72, 24 * 7, 24 * 30, 24 * 90, 24 * 365];
const TREND_LIMIT = 10;

router.get('/trending', async (req, res, next) => {
  try {
    const cached = await redis.get('trending:dreams').catch(() => null);
    if (cached) return res.json(JSON.parse(cached));

    let result = { rows: [] };
    let hours = TREND_WINDOWS_HOURS[TREND_WINDOWS_HOURS.length - 1];
    for (const h of TREND_WINDOWS_HOURS) {
      result = await pool.query(
        `SELECT s AS theme, COUNT(*) AS count
           FROM dreams d, unnest(d.symbols) s
          WHERE d.is_public = true
            AND d.created_at > NOW() - make_interval(hours => $1::int)
          GROUP BY s
         HAVING COUNT(*) >= 2
          ORDER BY count DESC, s ASC
          LIMIT ${TREND_LIMIT}`,
        [h]
      );
      hours = h;
      if (result.rows.length >= TREND_LIMIT) break;
    }

    const total = await pool.query(
      `SELECT COUNT(*) FROM dreams WHERE created_at > NOW() - make_interval(hours => $1::int) AND is_public = true`,
      [hours]
    );

    const data = {
      trending: result.rows.map((r, i) => ({
        rank: i + 1,
        theme: r.theme,
        count: parseInt(r.count),
      })),
      totalDreams: parseInt(total.rows[0].count),
      topDream: result.rows[0]?.theme || 'flying',
      // The apps label the list with this, so "trending" never claims a
      // recency the data does not have.
      windowHours: hours,
    };

    redis.set('trending:dreams', JSON.stringify(data), { ex: 300 }).catch(() => {});
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// GET /api/dreams/:id — single dream (used to poll dream-video render status)
router.get('/:id', authenticateToken, param('id').isUUID(), async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid dream ID' });
  try {
    const { rows } = await pool.query(
      `SELECT d.*, u.username, u.avatar_url
       FROM dreams d JOIN users u ON d.user_id = u.id
       WHERE d.id = $1`,
      [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Dream not found' });

    // Two separate guards, both previously missing.
    //
    // Visibility: a private dream is its author's alone. Without this, any
    // signed-in user holding an id could read anyone's unpublished transcript,
    // image and coordinates. 404 rather than 403 so the endpoint does not
    // confirm that an id exists.
    const dream = rows[0];
    if (!dream.is_public && dream.user_id !== req.user.id) {
      return res.status(404).json({ error: 'Dream not found' });
    }

    // Anonymity: ids for anonymous dreams ARE handed to clients (shapePost
    // returns the id while nulling the author), so without the mask this
    // endpoint would name an author the rest of the codebase works to hide.
    // The author still sees their own dream unmasked.
    res.json({ dream: dream.user_id === req.user.id ? dream : maskAnonymousRow(dream) });
  } catch (err) { next(err); }
});

module.exports = router;
