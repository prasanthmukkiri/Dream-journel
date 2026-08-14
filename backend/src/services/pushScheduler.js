// Daily push-campaign scheduler (IST, super-admin controlled).
//
// This deliberately does NOT poll. The original version ran a
// `cron.schedule('* * * * *')` tick whose first statement was a read of
// push_config — a query against Postgres every 60 seconds, forever, whether or
// not push was even enabled. On Neon that alone was enough to keep the compute
// permanently awake: it never saw the 5 minutes of idle it needs to autosuspend.
//
// Instead the schedule is event-driven. We read the config once, arm a single
// timer for the next due send, and touch the database again only when it
// actually matters:
//   • at fire time (re-read fresh, so a schedule edit is always respected),
//   • on a slow safety refresh (heals a replica whose cache went stale),
//   • immediately when an admin saves the schedule (see reschedule()).
// Between those, the scheduler makes no queries at all and Neon is free to sleep.
const pool = require('../config/database');
const { sendToTokens } = require('./pushService');
const { runLocked } = require('../utils/jobLock');
const logger = require('../config/logger');

// Safety re-read of push_config. Long on purpose — it exists only to heal a
// replica holding a stale schedule (an admin edit that landed on a *different*
// replica), since the serving replica re-arms immediately and every send
// re-reads the config first anyway.
const CONFIG_REFRESH_MS = 6 * 60 * 60 * 1000; // 6h

// If the process was down over the configured time, still send — but only
// within this window. A "good morning" campaign delivered eight hours late is
// worse than one quietly skipped, so past this we wait for tomorrow.
const CATCH_UP_MS = 60 * 60 * 1000; // 1h

// Used whenever the next run works out to "now or overdue" (a missed window, a
// failed send, a lost race). Retrying on a fixed floor rather than immediately
// is what keeps a persistent failure from becoming a tight re-fire loop.
const RETRY_DELAY_MS = 5 * 60 * 1000; // 5m

// Slack for a timer that fires marginally early (timer drift / clock skew).
const EARLY_TOLERANCE_MS = 30 * 1000;

let sendTimer = null;
let refreshTimer = null;

function istNow() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
}
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Today's configured send time, as a Date in the same IST-shifted domain as
// istNow() — so subtracting the two gives real elapsed milliseconds. Asia/Kolkata
// has no DST, so there is no spring-forward hour to fall into.
function dueToday(now, cfg) {
  const d = new Date(now);
  d.setHours(Number.isInteger(cfg.hour) ? cfg.hour : 9, Number.isInteger(cfg.minute) ? cfg.minute : 0, 0, 0);
  return d;
}

const readConfig = async () => (await pool.query('SELECT * FROM push_config WHERE id = 1')).rows[0] || null;

// Send one campaign to all opted-in users; logs a run row + updates counters.
async function sendCampaign(campaign, trigger = 'manual', sentBy = null) {
  const rows = (await pool.query(
    "SELECT expo_push_token FROM users WHERE push_enabled = true AND expo_push_token IS NOT NULL"
  )).rows;
  const tokens = rows.map((r) => r.expo_push_token);
  const res = await sendToTokens(tokens, { title: campaign.title, body: campaign.body, data: { deepLink: campaign.deep_link || '' } });
  const success = res.sent || 0;
  await pool.query('UPDATE push_campaigns SET send_count = send_count + 1, last_sent_at = NOW() WHERE id = $1', [campaign.id]).catch(() => {});
  await pool.query(
    'INSERT INTO push_runs (campaign_id, title, body, recipients, success, trigger, sent_by) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [campaign.id, campaign.title, campaign.body, tokens.length, success, trigger, sentBy]
  ).catch(() => {});
  return { recipients: tokens.length, success };
}

// Runs today's campaign if it is actually due. Returns a status the re-arm uses:
// 'sent' | 'already' | 'claimed' | 'disabled' | 'none' settle the day, 'early'
// means the timer beat the schedule and arm() should simply re-plan. Throwing
// means the attempt failed and is worth retrying inside the catch-up window.
async function runDailyIfDue() {
  const cfg = await readConfig(); // always fresh — an admin may have just moved the time
  if (!cfg || !cfg.enabled) return 'disabled';

  const now = istNow();
  if (now.getTime() < dueToday(now, cfg).getTime() - EARLY_TOLERANCE_MS) return 'early';

  const today = ymd(now);
  if (cfg.last_run_date && ymd(new Date(cfg.last_run_date)) === today) return 'already';

  // last_run_date above is a cheap filter, not a guard — every replica reads it
  // in the same tick and all see "not sent yet". The claim is what makes the
  // send exactly-once, so users never get the campaign twice.
  let outcome = 'none';
  const won = await runLocked('push-daily', today, async () => {
    const camps = (await pool.query('SELECT * FROM push_campaigns WHERE active = true ORDER BY sort_order ASC, created_at ASC')).rows;
    if (!camps.length) return;

    const idx = cfg.rotation === 'random' ? Math.floor(Math.random() * camps.length) : (cfg.last_index + 1) % camps.length;
    const r = await sendCampaign(camps[idx], 'scheduled', 'scheduler');
    await pool.query('UPDATE push_config SET last_index = $1, last_run_date = $2 WHERE id = 1', [idx, today]);
    logger.info('Scheduled campaign sent', { title: camps[idx].title, ...r });
    outcome = 'sent';
  });
  return won ? outcome : 'claimed'; // another replica holds today's claim
}

// Point the single timer at the next send. Every path through here ends with
// either an armed timer or a logged reason there isn't one — a scheduler that
// quietly stops arming would lose notifications indefinitely.
async function arm(settledToday = false) {
  clearTimeout(sendTimer);
  sendTimer = null;

  let cfg;
  try {
    cfg = await readConfig();
  } catch (e) {
    // DB unreachable (or cold and slow). Don't abandon the schedule — a
    // scheduler that dies on one bad read stays dead until the next deploy.
    logger.warn('Push scheduler config read failed — retrying', { error: e.message });
    sendTimer = setTimeout(() => { arm().catch(() => {}); }, RETRY_DELAY_MS);
    sendTimer.unref();
    return;
  }

  if (!cfg || !cfg.enabled) {
    logger.info('Push scheduler idle (disabled) — no timer armed');
    return; // reschedule() on re-enable, or the 6h refresh, brings it back
  }

  const now = istNow();
  const due = dueToday(now, cfg);
  const ranToday = settledToday || (cfg.last_run_date && ymd(new Date(cfg.last_run_date)) === ymd(now));
  let delay = due.getTime() - now.getTime();

  // Already handled today, or so far past the window that a late send would be
  // worse than none → aim at tomorrow instead.
  if (ranToday || delay < -CATCH_UP_MS) {
    due.setDate(due.getDate() + 1);
    delay = due.getTime() - now.getTime();
  }
  if (delay <= 0) delay = RETRY_DELAY_MS; // missed window / retry — never re-fire instantly

  sendTimer = setTimeout(fire, delay); // max delay is ~24h, well inside setTimeout's range
  sendTimer.unref(); // never hold the process open on shutdown
  // `due` holds IST wall-clock fields, so print them directly — toISOString()
  // would re-apply the host offset and log a time that isn't the one we armed.
  const at = `${ymd(due)} ${String(due.getHours()).padStart(2, '0')}:${String(due.getMinutes()).padStart(2, '0')} IST`;
  logger.info('Push scheduler armed', { at, inMinutes: Math.round(delay / 60000) });
}

async function fire() {
  sendTimer = null;
  let status = 'early';
  try {
    status = await runDailyIfDue();
  } catch (e) {
    status = 'failed'; // arm() will retry inside the catch-up window
    logger.warn('Push scheduler run failed', { error: e.message });
  }
  await arm(['sent', 'already', 'claimed', 'disabled', 'none'].includes(status)).catch((e) => {
    logger.warn('Push scheduler re-arm failed', { error: e.message });
  });
}

function startScheduler() {
  if (refreshTimer) return; // idempotent
  arm().catch((e) => logger.warn('Push scheduler arm failed', { error: e.message }));
  refreshTimer = setInterval(() => { arm().catch((e) => logger.warn('Push scheduler refresh failed', { error: e.message })); }, CONFIG_REFRESH_MS);
  refreshTimer.unref();
  logger.info('Push campaign scheduler started (event-driven, IST)');
}

// Apply a schedule change now instead of at the next refresh. Called by the
// admin route that saves push_config, so turning push on/off or moving the time
// takes effect on this replica immediately.
function reschedule() {
  return arm().catch((e) => logger.warn('Push scheduler reschedule failed', { error: e.message }));
}

module.exports = { startScheduler, sendCampaign, reschedule };
