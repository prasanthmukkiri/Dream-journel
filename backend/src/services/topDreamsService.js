// ─────────────────────────────────────────────────────────────────────────
//  Bi-monthly "Top Dreams" — ranking + AI-reviewed snapshots.
//
//  Every 2 calendar months (Jan-Feb, Mar-Apr, …, Jul-Aug, …) the community's
//  5 most-engaged public dreams are captured into top_dream_periods /
//  top_dream_entries. The CURRENT window is recomputed on a schedule ('live');
//  once its window ends it is frozen ('final') and stays browsable as an
//  archive. The feed just reads these snapshots — ranking + AI never run per
//  request.
// ─────────────────────────────────────────────────────────────────────────
const pool = require('../config/database');
const logger = require('../config/logger');
const { shapePost } = require('../utils/postShape');
const { reviewTopDreams } = require('./aiService');

const TOP_N = 5;
// Engagement weights — equal weighting: score = net + commenters + sharers.
// Each signal is still a quality/anti-gaming measure:
//   net       = upvotes − downvotes  (quality, not raw volume)
//   commenter = one DISTINCT user who commented (not raw comment spam)
//   sharer    = one DISTINCT user who shared
const W_NET = 1;
const W_COMMENTER = 1;
const W_SHARER = 1;
// Showcase diversity: at most this many dreams per author in the Top 5.
const MAX_PER_AUTHOR = 1;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');

// The 2-month window containing `date` (UTC, calendar-aligned to Jan).
function currentPeriod(date = new Date()) {
  const y = date.getUTCFullYear();
  const startMonth = Math.floor(date.getUTCMonth() / 2) * 2; // 0,2,4,6,8,10
  return periodFromKey(`${y}-${pad(startMonth + 1)}`);
}

// { periodKey, start, end (exclusive), label } for a "YYYY-MM" start-month key.
function periodFromKey(periodKey) {
  const [y, m] = periodKey.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1));
  const end = new Date(Date.UTC(y, m + 1, 1)); // exclusive upper bound
  return { periodKey, start, end, label: periodLabel(periodKey) };
}

function periodLabel(periodKey) {
  const [y, m] = periodKey.split('-').map(Number);
  const startIdx = m - 1;
  return `${MONTHS[startIdx]}–${MONTHS[(startIdx + 1) % 12]} ${y}`;
}

// Rank the top dreams created within a window by weighted engagement (v2).
// Signals: net votes (up−down), DISTINCT commenters, DISTINCT sharers. Each
// author appears at most MAX_PER_AUTHOR times (their best dream), for variety.
// Note: `likes`/`comments`/`shares` are aliased to the v2 signals so the stored
// snapshot + UI show exactly what drove the ranking (↑ net · commenters · shares).
async function computeTopFive({ start, end }) {
  const { rows } = await pool.query(
    `WITH scored AS (
       SELECT d.id, d.user_id, d.title, d.transcript, d.image_url, d.video_url,
              d.score, d.comment_count, d.created_at, d.is_anonymous,
              u.username, u.avatar_url,
              d.score AS net,
              COALESCE(d.share_count, 0) AS shares,
              (SELECT COUNT(DISTINCT c.user_id) FROM comments c WHERE c.dream_id = d.id)::int AS commenters
         FROM dreams d
         JOIN users u ON u.id = d.user_id
        WHERE d.is_public = true
          AND d.created_at >= $1 AND d.created_at < $2
     ),
     ranked AS (
       SELECT *,
              (GREATEST(net, 0) * $3 + commenters * $4 + shares * $5) AS engagement_score,
              ROW_NUMBER() OVER (
                PARTITION BY user_id
                ORDER BY (GREATEST(net, 0) * $3 + commenters * $4 + shares * $5) DESC, net DESC, created_at ASC
              ) AS author_rank
         FROM scored
     )
     SELECT id, user_id, title, transcript, image_url, video_url,
            score, comment_count, created_at, is_anonymous, username, avatar_url,
            net       AS likes,     -- ↑ shown as net score
            commenters AS comments, -- distinct commenters
            shares,
            engagement_score
       FROM ranked
      WHERE author_rank <= $6
      ORDER BY engagement_score DESC, net DESC, created_at ASC
      LIMIT ${TOP_N}`,
    [start, end, W_NET, W_COMMENTER, W_SHARER, MAX_PER_AUTHOR]
  );
  return rows;
}

// Compute + AI-review + persist one period's Top 5 with the given status.
// Safe to call repeatedly (replaces the period's entries). AI degrades to null.
async function snapshotPeriod(period, status = 'live') {
  const ranked = await computeTopFive(period);

  // AI review — one call for editorial + per-dream blurbs. Never fatal.
  let editorial = null;
  const reviewById = {};
  if (ranked.length) {
    try {
      const ai = await reviewTopDreams(period.label, ranked.map((r) => ({
        id: r.id, title: r.title, body: r.transcript,
        likes: r.likes, comments: r.comments, shares: r.shares,
      })));
      editorial = ai.editorial;
      for (const rv of ai.reviews) if (rv && rv.id) reviewById[rv.id] = String(rv.review || '').trim() || null;
    } catch (e) {
      logger.warn('top-dreams AI review failed (ranking kept)', { error: e.message });
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO top_dream_periods (period_key, period_start, period_end, status, editorial, computed_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (period_key) DO UPDATE
         SET editorial = EXCLUDED.editorial, computed_at = NOW(), status = EXCLUDED.status,
             period_start = EXCLUDED.period_start, period_end = EXCLUDED.period_end`,
      [period.periodKey, period.start, period.end, status, editorial]
    );
    // Replace the period's entries wholesale (rank order can change between runs).
    await client.query('DELETE FROM top_dream_entries WHERE period_key = $1', [period.periodKey]);
    for (let i = 0; i < ranked.length; i++) {
      const r = ranked[i];
      await client.query(
        `INSERT INTO top_dream_entries
           (period_key, dream_id, rank, engagement_score, likes, comments, shares, ai_review)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [period.periodKey, r.id, i + 1, r.engagement_score, r.likes, r.comments, r.shares, reviewById[r.id] || null]
      );
    }
    await client.query('COMMIT');
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    throw e;
  } finally { client.release(); }

  logger.info('Top-Dreams period snapshot', { period: period.periodKey, status, entries: ranked.length, reviewed: !!editorial });
  return { period: period.periodKey, entries: ranked.length };
}

// Recompute the current live period (and freeze any expired live period).
async function refreshCurrentPeriod(now = new Date()) {
  const period = currentPeriod(now);
  // Freeze any live period whose window has already ended (rollover).
  await pool.query(
    `UPDATE top_dream_periods SET status = 'final'
      WHERE status = 'live' AND period_end <= $1 AND period_key <> $2`,
    [now, period.periodKey]
  );
  return snapshotPeriod(period, 'live');
}

// One-time backfill for periods that existed before this feature shipped:
// snapshot every past 2-month window that has dreams but no entries yet, frozen
// as 'final'. Idempotent — skips periods already snapshotted.
async function backfillPeriods(now = new Date()) {
  const range = await pool.query('SELECT MIN(created_at) AS mn FROM dreams WHERE is_public = true');
  if (!range.rows[0].mn) return [];
  const currentKey = currentPeriod(now).periodKey;
  const done = [];
  let cursor = currentPeriod(new Date(range.rows[0].mn));
  // Walk forward 2 months at a time, up to (but not including) the current period.
  while (cursor.start < currentPeriod(now).start && cursor.periodKey !== currentKey) {
    const has = await pool.query('SELECT 1 FROM top_dream_entries WHERE period_key = $1 LIMIT 1', [cursor.periodKey]);
    if (!has.rows.length) {
      const res = await snapshotPeriod(cursor, 'final');
      if (res.entries) done.push(cursor.periodKey);
    }
    cursor = periodFromKey(advancePeriodKey(cursor.periodKey, 1));
  }
  return done;
}

// Advance a "YYYY-MM" period key by `delta` two-month steps.
function advancePeriodKey(periodKey, delta) {
  const [y, m] = periodKey.split('-').map(Number);
  const d = new Date(Date.UTC(y, (m - 1) + delta * 2, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

// ── Live current-period view ─────────────────────────────────────────────────
// The CURRENT period is recomputed live on every read, so the showcase reflects
// engagement as it happens — a dream that catches fire appears within minutes,
// not the next morning. Only the AI editorial/blurbs stay cached (regenerating
// them per request would burn Groq quota); they're refreshed in the background,
// throttled, whenever the live top-set drifts from what the cached copy covers.
// Archived ('final') periods keep their frozen snapshot (see getPeriodTop).
let lastReviewRefreshAt = 0;
let reviewRefreshing = false;
const REVIEW_REFRESH_MS = 20 * 60 * 1000; // regenerate AI copy at most this often

function triggerReviewRefresh(reason) {
  const now = Date.now();
  if (reviewRefreshing || now - lastReviewRefreshAt < REVIEW_REFRESH_MS) return;
  reviewRefreshing = true;
  lastReviewRefreshAt = now;
  Promise.resolve()
    .then(() => refreshCurrentPeriod()) // recompute + re-review so cached blurbs catch up
    .catch((e) => logger.warn('top-dreams background review refresh failed', { error: e.message, reason }))
    .finally(() => { reviewRefreshing = false; });
}

async function getLiveCurrentTop(userId) {
  const period = currentPeriod();
  const ranked = await computeTopFive(period); // live ranking + live counts
  if (!ranked.length) return null;             // empty window → caller falls back
  const ids = ranked.map((r) => r.id);

  const [meta, cached, votes] = await Promise.all([
    pool.query('SELECT editorial FROM top_dream_periods WHERE period_key = $1', [period.periodKey]),
    pool.query('SELECT dream_id, ai_review FROM top_dream_entries WHERE period_key = $1', [period.periodKey]),
    pool.query(
      `SELECT target_id, value FROM votes
        WHERE target_type = 'post' AND user_id = $1 AND target_id = ANY($2::uuid[])`,
      [userId, ids]
    ),
  ]);
  const reviewById = {};
  cached.rows.forEach((r) => { reviewById[r.dream_id] = r.ai_review; });
  const voteById = {};
  votes.rows.forEach((v) => { voteById[v.target_id] = v.value; });

  // Regenerate the AI copy in the background (throttled) when the live top set
  // has drifted from the cached review, or there's no editorial yet.
  const cachedSet = new Set(cached.rows.map((r) => r.dream_id));
  const setChanged = cachedSet.size !== ids.length || ids.some((id) => !cachedSet.has(id));
  if (!meta.rows[0]?.editorial || setChanged) triggerReviewRefresh(setChanged ? 'set-changed' : 'no-editorial');

  return {
    period: { key: period.periodKey, label: period.label, start: period.start, end: period.end, status: 'live' },
    editorial: meta.rows[0]?.editorial || null,
    entries: ranked.map((r, i) => ({
      rank: i + 1,
      likes: Number(r.likes || 0),
      comments: Number(r.comments || 0),
      shares: Number(r.shares || 0),
      engagement_score: Number(r.engagement_score || 0),
      ai_review: reviewById[r.id] || null,
      post: shapePost({ ...r, my_vote: voteById[r.id] || 0 }),
    })),
  };
}

// Read a period, hydrated with live post content + this user's vote.
// `periodKey` null / the current key → LIVE recomputation; older keys read their
// frozen snapshot. Returns null if the period isn't found.
async function getPeriodTop(periodKey, userId) {
  const curKey = currentPeriod().periodKey;
  const key = periodKey || curKey;
  if (key === curKey) return getLiveCurrentTop(userId); // active period is always live
  const p = await pool.query(
    'SELECT period_key, period_start, period_end, status, editorial FROM top_dream_periods WHERE period_key = $1',
    [key]
  );
  if (!p.rows[0]) return null;
  const meta = p.rows[0];

  const { rows } = await pool.query(
    `SELECT e.rank, e.engagement_score, e.likes, e.comments, e.shares, e.ai_review,
            d.id, d.user_id, d.title, d.transcript, d.image_url, d.video_url,
            d.score, d.comment_count, d.created_at, d.is_anonymous,
            u.username, u.avatar_url,
            COALESCE(v.value, 0) AS my_vote
       FROM top_dream_entries e
       JOIN dreams d ON d.id = e.dream_id
       JOIN users  u ON u.id = d.user_id
       LEFT JOIN votes v ON v.target_id = d.id AND v.target_type = 'post' AND v.user_id = $2
      WHERE e.period_key = $1
      ORDER BY e.rank ASC`,
    [key, userId]
  );

  return {
    period: {
      key: meta.period_key,
      label: periodLabel(meta.period_key),
      start: meta.period_start,
      end: meta.period_end,
      status: meta.status,
    },
    editorial: meta.editorial || null,
    // Renumber contiguously: deleted dreams cascade out of top_dream_entries,
    // which would otherwise leave rank holes (#2, #4…) in the showcase.
    entries: rows.map((r, i) => ({
      rank: i + 1,
      likes: Number(r.likes || 0),
      comments: Number(r.comments || 0),
      shares: Number(r.shares || 0),
      engagement_score: Number(r.engagement_score || 0),
      ai_review: r.ai_review || null,
      post: shapePost(r),
    })),
  };
}

// The period to feature in the feed: the current window if it already has a
// Top 5, otherwise the most recent period that does (so a just-started window
// with no posts yet doesn't show an empty section).
async function getFeaturedTop(userId) {
  const curKey = currentPeriod().periodKey;
  const cur = await getPeriodTop(curKey, userId);
  if (cur && cur.entries.length) return cur;
  const latest = await pool.query(
    `SELECT p.period_key
       FROM top_dream_periods p JOIN top_dream_entries e ON e.period_key = p.period_key
      GROUP BY p.period_key, p.period_start
      ORDER BY p.period_start DESC LIMIT 1`
  );
  if (latest.rows[0]) return getPeriodTop(latest.rows[0].period_key, userId);
  return cur; // may be null / empty
}

// All periods (newest first) for the browse/archive screen.
async function listPeriods() {
  const { rows } = await pool.query(
    `SELECT p.period_key, p.period_start, p.period_end, p.status,
            COUNT(e.id)::int AS entry_count
       FROM top_dream_periods p
       LEFT JOIN top_dream_entries e ON e.period_key = p.period_key
      GROUP BY p.period_key, p.period_start, p.period_end, p.status
      ORDER BY p.period_start DESC`
  );
  return rows.map((r) => ({
    key: r.period_key,
    label: periodLabel(r.period_key),
    start: r.period_start,
    end: r.period_end,
    status: r.status,
    entry_count: r.entry_count,
  }));
}

module.exports = {
  currentPeriod, periodFromKey, periodLabel,
  computeTopFive, snapshotPeriod, refreshCurrentPeriod, backfillPeriods,
  getPeriodTop, getFeaturedTop, listPeriods,
};
