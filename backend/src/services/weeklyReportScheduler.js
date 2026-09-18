// Weekly Dream Report notification.
//
// The report has existed since the Dream Report work and nothing pulled anyone
// back to it. This is that pull: once a week, a notification carrying a real
// fact about the person's own dreams, opening straight into their report.
//
// ── Not a poll ──────────────────────────────────────────────────────────
// Same discipline as pushScheduler.js and dreamReminderScheduler.js, and for
// the reason documented at length in the first: a scheduler that ticks every
// minute keeps Neon's compute permanently awake, because it never sees the five
// idle minutes it needs to autosuspend. So this arms ONE timer for the next
// weekly slot and touches the database only when that slot fires.
//
// ── Sunday 19:00 IST ────────────────────────────────────────────────────
// A week-in-review reads on a Sunday evening: the week is over, and it is early
// enough that nobody is asleep. IST, matching every other scheduled thing here
// — see migrate_dream_reminder.js on the timezone assumption.
//
// ── It will reach very few people at first, and that is correct ─────────
// Measured 2026-09-18: ONE real user recorded a dream in the last 7 days.
// weeklyReportCopy.js only produces a message when there is something true and
// specific to say, so most weeks most people get nothing. Sending "your week in
// dreams" to someone who recorded none of them is how an app loses notification
// permission, and permission does not come back. Reach grows with usage.
const pool = require('../config/database');
const { pushToUser } = require('./pushService');
const { runLocked } = require('../utils/jobLock');
const { weeklyCopy } = require('./weeklyReportCopy');
const logger = require('../config/logger');

const SEND_DOW = 0;    // Sunday (JS getDay())
const SEND_HOUR = 19;  // 19:00 IST
const SEND_MINUTE = 0;

// Heals a replica whose timer was lost; a fired slot re-arms on its own.
const REFRESH_MS = 6 * 60 * 60 * 1000;
// A week-in-review is not urgent, but a day late is a different message.
const CATCH_UP_MS = 6 * 60 * 60 * 1000;
const RETRY_DELAY_MS = 10 * 60 * 1000;
const EARLY_TOLERANCE_MS = 30 * 1000;

let sendTimer = null;
let refreshTimer = null;

function istNow() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
}

// ISO-ish week key, used as the job-lock run key so the send is exactly once
// per week across every replica.
function weekKey(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/**
 * The next Sunday 19:00 IST strictly after `now`. Exported for testing — this
 * arithmetic fails SILENTLY if it is wrong: the timer is armed for a moment
 * that never arrives, nothing throws, and nobody is ever notified.
 */
function nextSlotAfter(now) {
  const at = new Date(now);
  at.setHours(SEND_HOUR, SEND_MINUTE, 0, 0);
  let delta = (SEND_DOW - at.getDay() + 7) % 7;
  if (delta === 0 && at.getTime() <= now.getTime()) delta = 7; // today's slot has passed
  at.setDate(at.getDate() + delta);
  return at;
}

/** Everyone who could receive it, with the numbers their copy is built from. */
async function candidates() {
  const { rows } = await pool.query(`
    SELECT u.id,
           COUNT(*) FILTER (WHERE d.created_at > NOW() - INTERVAL '7 days')::int AS week_count,
           COUNT(d.id)::int AS total_count
      FROM users u
      LEFT JOIN dreams d ON d.user_id = u.id
     WHERE u.weekly_report_enabled = true
       AND u.push_enabled = true
       AND u.account_status = 'active'
       AND u.is_seed = false
     GROUP BY u.id
    HAVING COUNT(d.id) > 0`);
  return rows;
}

/** This week's symbols and dominant mood for one user, normalised like the report. */
async function weekFacts(userId) {
  const [week, recurring, mood] = await Promise.all([
    pool.query(`SELECT LOWER(TRIM(s)) AS label, COUNT(*)::int AS count
                  FROM dreams d, unnest(d.symbols) s
                 WHERE d.user_id = $1 AND d.created_at > NOW() - INTERVAL '7 days' AND TRIM(s) <> ''
                 GROUP BY 1 ORDER BY count DESC, label ASC LIMIT 5`, [userId]),
    pool.query(`SELECT LOWER(TRIM(s)) AS label, COUNT(*)::int AS count
                  FROM dreams d, unnest(d.symbols) s
                 WHERE d.user_id = $1 AND TRIM(s) <> ''
                 GROUP BY 1 HAVING COUNT(*) > 1 ORDER BY count DESC, label ASC LIMIT 3`, [userId]),
    pool.query(`SELECT LOWER(TRIM(mood)) AS label
                  FROM dreams WHERE user_id = $1 AND mood IS NOT NULL AND TRIM(mood) <> ''
                   AND created_at > NOW() - INTERVAL '7 days'
                 GROUP BY 1 ORDER BY COUNT(*) DESC, 1 ASC LIMIT 1`, [userId]),
  ]);
  return {
    weekSymbols: week.rows,
    allRecurring: recurring.rows,
    topMood: mood.rows[0] ? mood.rows[0].label : null,
  };
}

/** Send this week's reports. Exactly once per week across replicas. */
async function runWeekly(key) {
  let sent = 0;
  let skipped = 0;
  const won = await runLocked('weekly-report', key, async () => {
    const people = await candidates();
    for (const p of people) {
      try {
        const facts = await weekFacts(p.id);
        const copy = weeklyCopy({
          dreamsThisWeek: p.week_count,
          dreamsTotal: p.total_count,
          ...facts,
        });
        // No message means nothing true to say — that is a skip, not a failure.
        if (!copy) { skipped += 1; continue; }
        // pushToUser fans out to FCM and web-push, so one call covers Android
        // and the web app. Individually caught: one dead token must not end the run.
        await pushToUser(p.id, {
          title: copy.title,
          body: copy.body,
          data: { type: 'weekly_report', deepLink: 'report' },
        });
        sent += 1;
      } catch (_) { /* one user's push failing is not the run failing */ }
    }
    logger.info('Weekly dream reports sent', { week: key, eligible: people.length, sent, skipped });
  });
  return won ? { sent, skipped } : null;
}

/** Point the single timer at the next Sunday. Always ends armed, or says why not. */
async function arm() {
  clearTimeout(sendTimer);
  sendTimer = null;

  const now = istNow();
  const at = nextSlotAfter(now);
  const delay = Math.max(0, at.getTime() - now.getTime());

  sendTimer = setTimeout(async () => {
    try {
      const then = istNow();
      const due = nextSlotAfter(new Date(then.getTime() - 60 * 1000)); // the slot we armed for
      if (then.getTime() < due.getTime() - EARLY_TOLERANCE_MS) return arm(); // fired early
      if (then.getTime() - due.getTime() > CATCH_UP_MS) {
        logger.info('Weekly report slot missed — skipping to next week');
      } else {
        await runWeekly(weekKey(then));
      }
    } catch (e) {
      logger.warn('Weekly report run failed', { error: e.message });
      // Retry inside the window rather than losing the week entirely.
      sendTimer = setTimeout(() => { arm().catch(() => {}); }, RETRY_DELAY_MS);
      sendTimer.unref();
      return;
    } finally {
      // The one unacceptable outcome is a scheduler that stops arming.
      if (!sendTimer) arm().catch(() => {});
    }
  }, delay);
  sendTimer.unref();

  logger.info('Weekly dream report armed', {
    at: `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')} 19:00 IST`,
    inHours: Math.round(delay / 3600000),
  });
}

function startScheduler() {
  arm().catch((e) => logger.warn('Weekly report scheduler start failed', { error: e.message }));
  clearInterval(refreshTimer);
  refreshTimer = setInterval(() => { arm().catch(() => {}); }, REFRESH_MS);
  refreshTimer.unref();
}

module.exports = { startScheduler, nextSlotAfter, weekKey, runWeekly, candidates, weekFacts };
