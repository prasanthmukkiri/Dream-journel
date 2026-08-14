# Neon compute never autosuspended — audit & fix

**Date:** 2026-08-14 · **Scope:** `backend/` only · **Status:** implemented, awaiting deploy verification

At 81.28 of 100 CU-hours for the month with the Neon monitoring graph showing the
production endpoint continuously active, an audit found the backend was keeping
its own database awake around the clock.

---

## 1. Root cause

The production compute is **min 0.25 CU, max 2 CU, autosuspend 5 minutes**. It
scales to zero only after 5 minutes with no queries at all. Two server-side
timers ran 24/7, independent of any user, and both landed inside that window:

| # | Source | Cadence | Query |
|---|---|---|---|
| 1 | `services/pushScheduler.js:31,54` | **every 60s** | `SELECT * FROM push_config WHERE id = 1` |
| 2 | `server.js:226-228` | **every 4 min** | `SELECT 1` |

**(1)** was a `cron.schedule('* * * * *')` tick that read `push_config` as its
*first* statement — before the `enabled` check — so it queried every minute even
with push switched off, 1 440 times a day, to send at most once.

**(2)** was an explicit keep-alive. Its comment said *"ping every 4 minutes to
prevent Neon from going to sleep"* — added to hide cold starts, and doing exactly
that: the 4-minute interval sat just inside the 5-minute autosuspend window, so
the idle timer could never expire.

Either one alone was sufficient to prevent autosuspend. The arithmetic matches
the bill precisely: **81.28 CU-h ÷ 14 days ≈ 5.8 CU-h/day ≈ 0.25 CU × 24h.** The
endpoint had essentially never slept.

**Ruled out** (measured, not assumed): client polling (`AppShell` 30s/45s,
support, admin inbox) only runs while an app is open and stops when it closes;
`/api/status` reads a TTL-cached value, not the database; `topDreamsScheduler`
runs once daily; Socket.IO queries once per connection, not on a timer; the pool
releases connections after 30s idle. **No local backend was running** — verified
against the process list, which matters because Neon is shared local↔prod.

---

## 2. Changes made

### `backend/src/server.js` — recurring warm-up removed

```diff
-  // Warm up the DB connection immediately on start, then ping every 4 minutes
-  // to prevent Neon from going to sleep between requests.
-  const pool = require('./config/database');
-  const warmUp = () => pool.query('SELECT 1').catch(() => {});
-  warmUp();
-  setInterval(warmUp, 4 * 60 * 1000);
+  // One warm-up so the first real request doesn't also pay for opening the pool.
+  // There is deliberately NO recurring ping: [...] A cold start after genuine
+  // idle (roughly 0.5–3s on the first query) is expected and accepted.
+  require('./config/database').query('SELECT 1').catch(() => {});
```

The single boot warm-up is kept — it costs one query per deploy and saves the
first real request from paying pool-open latency.

### `backend/src/services/pushScheduler.js` — polling → event-driven

Rewritten so the schedule lives in memory and the database is touched only when
it matters. Full design in [`../architecture.md#3-background-jobs`](../architecture.md).

- **Boot:** read `push_config` once, compute the next due moment in IST, arm a
  single `setTimeout`.
- **Fire:** re-read the config fresh (an admin may have just moved it), send via
  the unchanged `runLocked('push-daily', <IST date>)` claim, re-arm.
- **Admin edit:** `PUT /api/admin/push/config` now calls `reschedule()`, so a
  schedule or enable/disable change takes effect immediately on that replica.
- **Safety refresh:** every 6 hours — long enough to leave Neon idle, short
  enough to heal a replica whose cached schedule went stale.
- **Disabled:** no timer armed at all, zero queries.

Everything load-bearing was preserved: configured time, IST behaviour,
enabled/disabled state, daily execution, the distributed `job_runs` claim that
makes delivery exactly-once across replicas, and `sendCampaign()` (still shared
with the admin send-now endpoint).

Added robustness that the per-minute version did not have:
- **Catch-up (1h):** a send missed because the process was down still goes out on
  restart, if within the hour. The old version simply lost it — the tick had to
  land on the exact minute.
- **Retry floor (5 min):** a failed send releases its claim and retries inside
  the catch-up window, on a floor that prevents a hot re-fire loop.
- **Stale-timer self-correction:** a timer armed against an old schedule finds it
  isn't due, sends nothing, and re-arms. Stale state can waste a wake-up; it
  cannot cause a wrong or duplicate send.
- **DB-unreachable resilience:** a failed config read retries rather than
  silently leaving the scheduler dead until the next deploy.

**Not chosen: a persistent job queue.** pg-boss/BullMQ would add a dependency and
operational surface to run a job *once a day*. The existing Postgres `job_runs`
claim already provides crash-safe, restart-safe, replica-safe exactly-once
semantics, and the schedule itself is fully recoverable from `push_config` on
boot — so nothing is lost by holding the *timer* in memory. State stays in the
database; only the countdown is in the process.

### `backend/src/server.js` — health check split

`/health` was doing `SELECT 1` on every hit, which makes any short-interval
monitor a keep-alive.

- **`GET /health`** — liveness, **no database access**: `{status, timestamp, uptime}`.
- **`GET /health/db`** — the previous deep check, kept for readiness/alerting.
  503 when Postgres is unreachable; timeout raised 2s → 5s so a merely *sleeping*
  database isn't misreported as down during its cold start.

A restart cannot fix a dead database, so liveness deliberately doesn't fail on
one. `railway.toml` sets no `healthcheckPath`; if one is set in the Railway
dashboard it must point at `/health`.

### Not changed (deliberately)

The pool (`max: 10`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 30000`)
— the audit found no issue with it; 30s idle release is already correct. Also out
of scope by instruction: the 779-call dreams query, schema, and Neon settings.

---

## 3. Testing performed

No test framework is installed in `backend/` and the project has no TypeScript,
so "run tests/typecheck" was not applicable. Instead the scheduler was exercised
through a purpose-built harness that stubs the pool, `pushService` and logger via
`require.cache`, and fakes `Date`/timers — running the **real** scheduler code
deterministically without touching shared Neon. **33 assertions, all passing:**

| Area | Verified |
|---|---|
| Disabled | no timer armed; exactly 1 query; reason logged |
| Normal schedule | armed to the minute; **exactly 1 query per arm**; no timer under 6h |
| Missed by 10 min | catch-up via the 5-minute floor |
| Missed by 3h | skips to tomorrow — no stale late blast |
| Already sent today | arms tomorrow, sends nothing |
| Fire at due time | sends **once**, rotates the campaign, stamps `last_run_date`, writes `push_runs` with `trigger=scheduled`, re-arms ~24h |
| Duplicate protection | second fire sends nothing; a replica losing the `job_runs` claim sends nothing |
| Restart mid-day | arms tomorrow, no resend |
| Restart before send | still fires today |
| Admin edit | re-arms to the new time; disable clears the timer |
| Stale timer | fires at the old time, sends nothing, re-arms to the new time |
| DB unreachable | retries in 5 min, scheduler stays alive, failure logged |
| Send failure | logged, claim released, retried in 5 min, retry then succeeds |

Also verified: `node --check` on all three changed files; a repo-wide grep
confirming the only remaining `setInterval` in `backend/src` is the scheduler's
6-hour refresh and the only remaining `cron.schedule` is the daily Top-Dreams
job; and no local backend process running against shared Neon.

---

## 4. Expected impact

| | Before | After |
|---|---|---|
| Scheduler queries/day | 1 440 | ~5–12 |
| Keep-alive queries/day | 360 | 0 |
| Health-check DB queries | 1 per probe | 0 |
| Longest guaranteed idle gap | **4 min** (< 5 min autosuspend) | hours |
| Idle CU-hours/month | **~180** (0.25 CU × 730h, never suspends) | **< 5** |

The fixed 24/7 idle tax is removed; what remains is compute driven by real
traffic, which is the cost that should exist. Note each wake keeps the compute up
for at least the 5-minute autosuspend window, so ~6 scheduler wakes/day ≈ 30
min/day ≈ **~4 CU-h/month** — negligible against the ~180 it replaces.

**Trade-off — cold start.** The first query after an idle period now pays roughly
0.5–3s while Neon resumes. This is the cost the deleted keep-alive was paying
~180 CU-h/month to hide. It shows up on the first request after a quiet stretch
(overnight, early post-launch). If it proves to hurt real users, the tuning knob
is Neon's autosuspend delay — not another keep-alive.

---

## 5. Verification after deploy

Runtime confirmation must happen against production; the first two are quick
`curl`s, the third needs the Neon console.

```bash
# 1. Liveness no longer reports on the DB (before: {"status":"ok",…,"db":"ok"})
curl -s https://api.pravshi.com/health          # expect {"status":"ok","timestamp":…,"uptime":N}, no "db"
# 2. Deep check still works
curl -s https://api.pravshi.com/health/db       # expect {"status":"ok",…,"db":"ok"}
# 3. Railway logs at boot: "Push scheduler armed" with the next send time
```

Then leave the app idle **10+ minutes** with no traffic and confirm in the Neon
console that the production endpoint reports **Idle**. Until that is observed,
autosuspend is **NOT VERIFIED** — everything above establishes that nothing in
the code still pings on a sub-5-minute cadence, which is necessary but only
provable in production.

Push delivery should be smoke-tested without waiting for the real send time via
the admin console's **send now** (`POST /api/admin/push/campaigns/:id/send`), and
the scheduled path confirmed by watching for the `Scheduled campaign sent` log at
the configured IST time the following day.
