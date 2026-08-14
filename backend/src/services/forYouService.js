// ─────────────────────────────────────────────────────────────────────────
//  PHASE 2 — For You feed: candidate generation → scoring → diversification
//  → seen-marking → page.  PHASE 3 — cold start fallback.
//  All weights/thresholds come from config/feedConfig.js.
// ─────────────────────────────────────────────────────────────────────────
const feedConfig = require('../config/feedConfig');
const { parseVector, cosine } = require('./embeddingService');
const { getBlockedIds } = require('./moderation');
const { shapePost } = require('../utils/postShape');
const logger = require('../config/logger');

// Columns every candidate query returns (embedding stripped before responding).
// Includes everything shapePost needs (score/is_anonymous/my_vote/my_save) so the
// For You feed renders in the exact same card as Hot/New/Top — plus the raw
// signal columns (symbols/themes/mood/embedding/dreamt/play) used by the ranker.
const COLS = `
  d.id, d.user_id, d.title, d.transcript, d.image_url, d.video_url, d.audio_url,
  d.symbols, d.emotions, d.themes, d.mood, d.like_count, d.created_at,
  d.score, d.is_anonymous,
  COALESCE(d.dreamt_count, 0) AS dreamt_count,
  COALESCE(d.play_count, 0)   AS play_count,
  d.embedding::text           AS embedding,
  u.username, u.avatar_url,
  COALESCE(v.value, 0)        AS my_vote,
  (sp.user_id IS NOT NULL)    AS my_save,
  COALESCE(l.liked, false)    AS liked_by_me,
  COALESCE(c.comment_count,0) AS comment_count
`;

// Shared filters: public, not the viewer's own, not already seen. ($1 = viewer)
// NOTE: we intentionally do NOT require an image — most dreams are text/audio,
// and gating recommendations on images shrinks the candidate pool by ~90% and
// dead-ends the feed. Media is a ranking signal (below), never an entry ticket.
const BASE = `
  FROM dreams d
  JOIN users u ON u.id = d.user_id
  LEFT JOIN votes v ON v.target_id = d.id AND v.target_type = 'post' AND v.user_id = $1
  LEFT JOIN saved_posts sp ON sp.dream_id = d.id AND sp.user_id = $1
  LEFT JOIN LATERAL (SELECT true AS liked FROM likes WHERE dream_id = d.id AND user_id = $1) l ON true
  LEFT JOIN LATERAL (SELECT COUNT(*) AS comment_count FROM comments WHERE dream_id = d.id) c ON true
  WHERE d.is_public = true
    AND d.user_id <> $1
    AND NOT EXISTS (SELECT 1 FROM dream_impressions di WHERE di.user_id = $1 AND di.dream_id = d.id)
`;

async function loadViewer(userId, pool) {
  const { rows } = await pool.query(
    `SELECT
       u.taste_vector::text AS taste,
       u.onboarding_interests AS interests,
       (SELECT COUNT(*) FROM dreams WHERE user_id = u.id) AS authored,
       (SELECT mood FROM dreams
          WHERE user_id = u.id AND mood IS NOT NULL AND created_at > NOW() - INTERVAL '30 days'
          GROUP BY mood ORDER BY COUNT(*) DESC, MAX(created_at) DESC LIMIT 1) AS dominant_mood
     FROM users u WHERE u.id = $1`,
    [userId]
  );
  const r = rows[0] || {};
  return {
    taste: parseVector(r.taste),
    interests: Array.isArray(r.interests) ? r.interests : [],
    authored: parseInt(r.authored, 10) || 0,
    dominantMood: r.dominant_mood || null,
  };
}

async function loadAffinitySets(userId, pool) {
  const followed = new Set();
  const interacted = new Set();
  const f = await pool.query('SELECT following_id FROM follows WHERE follower_id = $1', [userId]);
  f.rows.forEach(r => followed.add(r.following_id));
  const i = await pool.query(
    `SELECT DISTINCT d.user_id FROM dreams d WHERE d.id IN (
        SELECT dream_id FROM likes        WHERE user_id = $1
        UNION SELECT dream_id FROM dreamt_this  WHERE user_id = $1
        UNION SELECT dream_id FROM dream_plays  WHERE user_id = $1
     )`,
    [userId]
  );
  i.rows.forEach(r => interacted.add(r.user_id));
  return { followed, interacted };
}

const ageHours = (createdAt) => (Date.now() - new Date(createdAt).getTime()) / 3.6e6;
const recencyScore = (createdAt) => Math.exp(-ageHours(createdAt) / feedConfig.forYou.recencyHalfLifeHours);
const socialScore = (dreamt, play) =>
  Math.min(1, Math.log(1 + (dreamt || 0) + (play || 0)) / feedConfig.forYou.socialLogDivisor);

// No more than N dreams from one author per sliding window of M items.
function diversify(sorted) {
  const { maxPerAuthorPerWindow: max, windowSize } = feedConfig.forYou.diversity;
  const out = [];
  const pool = [...sorted];
  const windowCount = (author) => {
    let c = 0;
    for (let i = Math.max(0, out.length - windowSize); i < out.length; i++) {
      if (out[i].user_id === author) c++;
    }
    return c;
  };
  while (pool.length) {
    let idx = pool.findIndex(c => windowCount(c.user_id) < max);
    if (idx === -1) idx = 0; // everything violates → place best to make progress
    out.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return out;
}

function dedupe(lists) {
  const seen = new Set();
  const merged = [];
  for (const list of lists) {
    for (const d of list) {
      if (!seen.has(d.id)) { seen.add(d.id); merged.push(d); }
    }
  }
  return merged;
}

async function markSeen(userId, ids, pool) {
  if (!ids.length) return;
  const values = ids.map((_, i) => `($1, $${i + 2})`).join(',');
  await pool.query(
    `INSERT INTO dream_impressions (user_id, dream_id) VALUES ${values}
     ON CONFLICT (user_id, dream_id) DO NOTHING`,
    [userId, ...ids]
  );
}

// ── PHASE 3 — cold start ────────────────────────────────────────────────────
async function coldStart(viewer, userId, pool) {
  const { rows } = await pool.query(`SELECT ${COLS} ${BASE} ORDER BY d.created_at DESC LIMIT 150`, [userId]);
  const w = feedConfig.coldStart.weights;
  const interests = new Set((viewer.interests || []).map(s => String(s).toLowerCase()));

  const scored = rows.map(d => {
    const tags = [...(d.symbols || []), ...(d.themes || [])].map(s => String(s).toLowerCase());
    const hits = tags.filter(t => interests.has(t)).length;
    const overlap = interests.size ? Math.min(1, hits / interests.size) : 0;
    // AI-generated dreams (an image/video exists) are the most striking first
    // impression, so give them a strong lift for brand-new users.
    const aiVisual = (d.image_url || d.video_url) ? 1 : 0;
    const score =
      w.trending * socialScore(d.dreamt_count, d.play_count) +
      w.recency * recencyScore(d.created_at) +
      w.interestOverlap * overlap +
      (w.aiVisual || 0) * aiVisual;
    return { ...d, _score: score };
  }).sort((a, b) => b._score - a._score);

  return diversify(scored);
}

// ── PHASE 2 — warm path ─────────────────────────────────────────────────────
async function warm(viewer, userId, pool) {
  const cfg = feedConfig.forYou;
  const c = cfg.candidates;
  const tasteLit = `[${viewer.taste.join(',')}]`;

  const [nn, follows, trending, explore, aff] = await Promise.all([
    pool.query(
      `SELECT ${COLS} ${BASE} AND d.embedding IS NOT NULL ORDER BY d.embedding <=> $2::vector LIMIT $3`,
      [userId, tasteLit, c.nearestNeighbours]
    ),
    pool.query(
      `SELECT ${COLS} ${BASE} AND d.user_id IN (SELECT following_id FROM follows WHERE follower_id = $1)
       ORDER BY d.created_at DESC LIMIT $2`,
      [userId, c.recentFromFollows]
    ),
    pool.query(
      `SELECT ${COLS} ${BASE} AND d.created_at > NOW() - ($2 || ' hours')::interval
       ORDER BY (COALESCE(d.dreamt_count,0) + COALESCE(d.play_count,0)) DESC, d.created_at DESC LIMIT $3`,
      [userId, String(cfg.trendingWindowHours), c.trending]
    ),
    pool.query(
      `SELECT ${COLS} ${BASE} AND d.user_id NOT IN (SELECT following_id FROM follows WHERE follower_id = $1)
       ORDER BY RANDOM() LIMIT $2`,
      [userId, c.exploration]
    ),
    loadAffinitySets(userId, pool),
  ]);

  const candidates = dedupe([nn.rows, follows.rows, trending.rows, explore.rows]).slice(0, c.total);
  const w = cfg.weights;

  const scored = candidates.map(d => {
    const emb = parseVector(d.embedding);
    const similarity = emb ? Math.max(0, cosine(emb, viewer.taste)) : 0;
    const recency = recencyScore(d.created_at);
    const social = socialScore(d.dreamt_count, d.play_count);
    const affinity = aff.followed.has(d.user_id) ? cfg.affinity.follows
      : aff.interacted.has(d.user_id) ? cfg.affinity.priorInteraction
      : cfg.affinity.none;
    const moodMatch = (viewer.dominantMood && d.mood === viewer.dominantMood)
      ? cfg.moodMatch.match : cfg.moodMatch.mismatch;
    const score =
      w.similarity * similarity + w.recency * recency + w.social * social +
      w.affinity * affinity + w.moodMatch * moodMatch;
    return { ...d, _score: score };
  }).sort((a, b) => b._score - a._score);

  return diversify(scored);
}

// Fallback pool: recent public dreams (not own, not blocked), ignoring the
// "already seen" filter. Used to top up when the personalized/unseen pool runs
// dry so the feed never dead-ends to "No dreams yet." Shaped like the main feed.
async function backfill(userId, pool, excludeIds, blockedIds, limit) {
  if (limit <= 0) return [];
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
        AND d.user_id <> $1
        AND d.user_id <> ALL($2::uuid[])
        AND ($3::uuid[] = '{}' OR d.id <> ALL($3::uuid[]))
      ORDER BY (d.score + 1) / POWER(EXTRACT(EPOCH FROM (NOW() - d.created_at)) / 3600 + 2, 1.5) DESC
      LIMIT $4`,
    [userId, blockedIds, excludeIds, limit]
  );
  return rows.map(shapePost);
}

// The viewer's own dreams from the last MINE_WINDOW_HOURS, newest first.
//
// Every other candidate source excludes the viewer (BASE carries
// `d.user_id <> $1`), which is right for recommendations but meant a dream you
// had just posted showed up in no feed you could reach — the Feed tab is For
// You, and your own dream was filtered out of it. Posting should put your dream
// in front of you first, so these get pinned to the top of the page.
//
// Unseen-only, and marked seen with the rest of the page, so a dream pins once
// and doesn't reappear as you scroll on.
const MINE_WINDOW_HOURS = 24;
const MINE_MAX = 3;

async function ownFresh(userId, pool) {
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
      WHERE d.user_id = $1
        AND d.is_public = true
        AND d.created_at > NOW() - ($2 || ' hours')::interval
        AND NOT EXISTS (SELECT 1 FROM dream_impressions di WHERE di.user_id = $1 AND di.dream_id = d.id)
      ORDER BY d.created_at DESC
      LIMIT $3`,
    [userId, String(MINE_WINDOW_HOURS), MINE_MAX]
  ).catch(() => ({ rows: [] })); // never let this break the feed
  return rows.map(shapePost);
}

// ── Entry point ─────────────────────────────────────────────────────────────
async function buildForYouPage(userId, pool) {
  const viewer = await loadViewer(userId, pool);
  const blockedIds = await getBlockedIds(userId, pool);
  const blocked = new Set(blockedIds);

  // Build the ranked pool of UNSEEN candidates (cold-start or warm/personalized).
  const build = async () => {
    const cold = !viewer.taste || viewer.authored < feedConfig.coldStart.minAuthoredDreams;
    let ranked = cold ? await coldStart(viewer, userId, pool) : await warm(viewer, userId, pool);
    if (blocked.size) ranked = ranked.filter(d => !blocked.has(d.user_id));
    return { ranked, cold };
  };

  let { ranked, cold } = await build();

  // ── Infinite feed ──────────────────────────────────────────────────────────
  // The old behaviour dead-ended the moment the unseen pool ran dry (it showed
  // one backfill page then set hasMore=false, so the feed "just stopped" after a
  // few dreams). Instead, when the viewer has seen everything, RECYCLE the deck —
  // clear their impressions and rebuild — so the feed keeps flowing forever,
  // re-ranked each pass (Reels-style: exhausting fresh content loops you back
  // through the catalogue rather than hitting a wall).
  if (ranked.length === 0) {
    await pool.query('DELETE FROM dream_impressions WHERE user_id = $1', [userId]);
    ({ ranked, cold } = await build());
  }

  const pageSize = feedConfig.forYou.pageSize;

  // Your own fresh dreams ride at the top; recommendations fill the rest.
  const mine = await ownFresh(userId, pool);
  const mineIds = mine.map(p => p.id);

  const page = ranked.slice(0, Math.max(0, pageSize - mine.length));
  const ids = page.map(d => d.id);

  try { await markSeen(userId, [...mineIds, ...ids], pool); }
  catch (err) { logger.warn('markSeen failed', { error: err.message }); }

  // Shape through the shared normalizer so For You cards are byte-identical to
  // the Hot/New/Top feed (anonymity rules, media, votes, mood, symbols).
  // `mine` is already shaped; BASE excludes the viewer, so the two can't overlap.
  let posts = [...mine, ...page.map(shapePost)];

  // If this cycle's tail is short, top up the page with recent public dreams so
  // every page arrives full.
  if (posts.length < pageSize) {
    const fill = await backfill(userId, pool, [...mineIds, ...ids], blockedIds, pageSize - posts.length);
    if (fill.length) posts = posts.concat(fill);
  }

  // Keep paging as long as the catalogue can sustain a feed: more unseen this
  // cycle → obviously more; otherwise it's still "more" whenever the public pool
  // is bigger than a page (the next call recycles and continues). Only a genuinely
  // tiny catalogue (≤ one page) ends the scroll.
  let hasMore = ranked.length > pageSize;
  if (!hasMore) {
    const { rows } = await pool.query(
      `SELECT COUNT(*)::int AS n FROM dreams d
        WHERE d.is_public = true AND d.user_id <> $1
          AND ($2::uuid[] = '{}' OR d.user_id <> ALL($2::uuid[]))`,
      [userId, blockedIds]
    );
    hasMore = (rows[0]?.n || 0) > pageSize;
  }

  return { posts, hasMore, cold };
}

module.exports = { buildForYouPage };
