// Per-user morning reminder — "before it fades, what did you dream?"
//
// The one thing a dream journal has to do that nothing here did. Measured on
// the real user base: 42% of signups ever record a dream, 15% ever record a
// second, and 8 of 11 first dreams happened within an hour of signing up.
// Nobody comes back on their own, because nothing has ever asked them to —
// every notification the app sent was reactive (like / comment / follow).
//
// Dreams fade within minutes of waking. A prompt that arrives at any other time
// is a prompt about a dream the user can no longer remember.
//
// ── Why this is not a poll ──────────────────────────────────────────────
// Modelled on pushScheduler.js, and for the reason documented there at length:
// its predecessor ticked every 60 seconds, and that alone kept Neon's compute
// permanently awake because it never saw the 5 idle minutes it needs to
// autosuspend. So this is event-driven too — it reads the set of slots users
// have actually chosen, arms ONE timer for the next of them, and touches the
// database only when a slot fires.
//
// That is what reminder_minute IN (0, 30) buys: at most 48 slots a day, and a
// "next slot" that can be computed in a single indexed query.
//
// Times are IST, like pushScheduler. See migrate_dream_reminder.js — the
// product assumes an Indian audience today and this is one more place that
// needs a stored per-user timezone before it doesn't.
const pool = require('../config/database');
const { pushToUser } = require('./pushService');
const { runLocked } = require('../utils/jobLock');
const logger = require('../config/logger');

// Heals a replica whose idea of the slot set went stale (someone enabled a
// reminder on a different replica). Long, because a slot firing re-arms anyway.
const REFRESH_MS = 6 * 60 * 60 * 1000; // 6h

// A reminder is worthless late — the whole point is to catch someone at waking.
// Past this we skip rather than deliver "good morning" at lunchtime.
const CATCH_UP_MS = 20 * 60 * 1000; // 20m

const RETRY_DELAY_MS = 5 * 60 * 1000;
const EARLY_TOLERANCE_MS = 30 * 1000;

let slotTimer = null;
let refreshTimer = null;

function istNow() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
}
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const slotKey = (h, m) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

// Copy varies so a daily notification does not become wallpaper. Every line has
// to work at the moment of waking and has to ask for the dream, not for the app.
const LINES = [
  { title: 'Before it fades', body: 'What did you dream last night?' },
  { title: 'Good morning', body: 'Catch it while you still remember.' },
  { title: 'Still there?', body: 'Write the dream down before it goes.' },
  { title: 'One minute', body: 'Say last night’s dream out loud — that is all it takes.' },
  { title: 'Before the day starts', body: 'What happened while you were asleep?' },
];

/** The distinct slots users have actually chosen, ordered through the day. */
async function readSlots() {
  const { rows } = await pool.query(
    `SELECT DISTINCT reminder_hour AS h, reminder_minute AS m
       FROM users
      WHERE reminder_enabled = true AND push_enabled = true
      ORDER BY 1, 2`
  );
  return rows.map((r) => ({ h: r.h, m: r.m }));
}

/** Who is due in this slot and has NOT already recorded a dream today. */
async function recipients(h, m) {
  // last_dream_date is maintained by utils/streak.js. Skipping people who have
  // already journalled today matters more than it looks: nagging someone to do
  // the thing they just did is the fastest way to lose notification permission.
  const { rows } = await pool.query(
    `SELECT id FROM users
      WHERE reminder_enabled = true
        AND push_enabled = true
        AND reminder_hour = $1
        AND reminder_minute = $2
        AND account_status = 'active'
        AND (last_dream_date IS NULL OR last_dream_date < CURRENT_DATE)`,
    [h, m]
  );
  return rows.map((r) => r.id);
}

/** Send one slot's reminders. Exactly once per slot per day across replicas. */
async function fireSlot(h, m, dayKey) {
  let sent = 0;
  const won = await runLocked('dream-reminder', `${dayKey}:${slotKey(h, m)}`, async () => {
    const ids = await recipients(h, m);
    if (!ids.length) return;
    const line = LINES[Math.floor(Math.random() * LINES.length)];
    // pushToUser fans out to FCM and web-push, so one call covers Android and
    // the web app — there is no per-platform delivery code anywhere here.
    // Sequential and individually caught: one dead token must not stop the rest.
    for (const id of ids) {
      try {
        await pushToUser(id, { ...line, data: { type: 'reminder', deepLink: 'record' } });
        sent += 1;
      } catch (_) { /* one user's push failing is not the slot failing */ }
    }
    logger.info('Dream reminders sent', { slot: slotKey(h, m), due: ids.length, sent });
  });
  return won ? sent : null; // null = another replica owns this slot today
}

/**
 * Next slot due, as { at: Date, h, m }, or null when nobody has one enabled.
 * Exported for testing — the arithmetic is the part that silently goes wrong.
 */
function nextSlotAfter(now, slots) {
  if (!slots.length) return null;
  const mins = now.getHours() * 60 + now.getMinutes();
  const sorted = [...slots].sort((a, b) => a.h * 60 + a.m - (b.h * 60 + b.m));
  const todays = sorted.find((s) => s.h * 60 + s.m > mins);
  const pick = todays || sorted[0]; // nothing left today → first slot tomorrow
  const at = new Date(now);
  at.setHours(pick.h, pick.m, 0, 0);
  if (!todays) at.setDate(at.getDate() + 1);
  return { at, h: pick.h, m: pick.m };
}

/** Point the single timer at the next slot. Always ends armed, or says why not. */
async function arm() {
  clearTimeout(slotTimer);
  slotTimer = null;

  let slots;
  try {
    slots = await readSlots();
  } catch (e) {
    // A scheduler that dies on one bad read stays dead until the next deploy.
    logger.warn('Reminder slot read failed — retrying', { error: e.message });
    slotTimer = setTimeout(() => { arm().catch(() => {}); }, RETRY_DELAY_MS);
    slotTimer.unref();
    return;
  }

  const now = istNow();
  const next = nextSlotAfter(now, slots);
  if (!next) {
    logger.info('Dream reminder scheduler idle — nobody has one enabled');
    return; // the 6h refresh, or reschedule(), brings it back
  }

  const delay = Math.max(0, next.at.getTime() - now.getTime());
  slotTimer = setTimeout(async () => {
    try {
      const then = istNow();
      const due = new Date(then);
      due.setHours(next.h, next.m, 0, 0);

      if (then.getTime() < due.getTime() - EARLY_TOLERANCE_MS) return arm(); // fired early, re-plan
      if (then.getTime() - due.getTime() > CATCH_UP_MS) {
        logger.info('Dream reminder slot missed — skipping', { slot: slotKey(next.h, next.m) });
      } else {
        await fireSlot(next.h, next.m, ymd(then));
      }
    } catch (e) {
      logger.warn('Dream reminder slot failed', { error: e.message });
    } finally {
      // Re-arm whatever happened. The one unacceptable outcome is a scheduler
      // that stops arming, because nobody would ever be reminded again.
      arm().catch(() => {});
    }
  }, delay);
  slotTimer.unref();

  logger.info('Dream reminder armed', { slot: slotKey(next.h, next.m), inMinutes: Math.round(delay / 60000) });
}

/** Called when a user changes their reminder, so a new slot takes effect now. */
function reschedule() {
  arm().catch(() => {});
}

function startScheduler() {
  arm().catch((e) => logger.warn('Dream reminder scheduler start failed', { error: e.message }));
  clearInterval(refreshTimer);
  refreshTimer = setInterval(() => { arm().catch(() => {}); }, REFRESH_MS);
  refreshTimer.unref();
}

module.exports = { startScheduler, reschedule, nextSlotAfter, fireSlot, LINES };
