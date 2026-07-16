// Bi-monthly Top-Dreams scheduler. Recomputes the current period's Top 5 +
// AI review once a day (03:30 IST) and freezes any expired window. Also seeds
// the current period once on boot if it has no snapshot yet, so the feed's
// showcase is populated the first time the server runs.
const cron = require('node-cron');
const pool = require('../config/database');
const logger = require('../config/logger');
const { runLocked } = require('../utils/jobLock');
const { refreshCurrentPeriod, backfillPeriods, currentPeriod } = require('./topDreamsService');

const ymd = (d) => d.toISOString().slice(0, 10);

async function refreshIfMissingOnBoot() {
  // Seed the current period if it has no snapshot yet.
  const key = currentPeriod().periodKey;
  const exists = await pool.query('SELECT 1 FROM top_dream_periods WHERE period_key = $1', [key]);
  if (!exists.rows.length) {
    logger.info('Top-Dreams: seeding current period on boot', { period: key });
    await refreshCurrentPeriod();
  }
  // One-time backfill of past periods that predate this feature (frozen archive).
  const filled = await backfillPeriods();
  if (filled.length) logger.info('Top-Dreams: backfilled past periods', { periods: filled });
}

function startScheduler() {
  // Daily at 03:30 IST (server cron uses local time; keep it low-traffic).
  // Claimed per day so replicas don't each pay for the same Groq review call.
  cron.schedule('30 3 * * *', () => {
    runLocked('top-dreams-refresh', ymd(new Date()), () => refreshCurrentPeriod())
      .catch((e) => logger.warn('top-dreams refresh failed', { error: e.message }));
  }, { timezone: 'Asia/Kolkata' });

  // Boot seed races too: every replica starts at once during a deploy. Keyed by
  // day so a later redeploy can still seed if the first attempt found nothing.
  runLocked('top-dreams-boot', ymd(new Date()), () => refreshIfMissingOnBoot())
    .catch((e) => logger.warn('top-dreams boot seed failed', { error: e.message }));
  logger.info('Top-Dreams scheduler started (daily 03:30 IST)');
}

module.exports = { startScheduler };
