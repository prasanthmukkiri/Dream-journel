# Hallune — Runtime Architecture

How the running system is put together: what connects to what, what runs on a
timer, and what each health endpoint promises. Product/domain rules live in
`CLAUDE.md`; this file covers the runtime.

---

## 1. Topology

```
Android (Expo / app.echodream) ─┐
Web (Vercel, hallune.pravshi.com) ─┼─→ Cloudflare ─→ Railway (Express + Socket.IO) ─┬─→ Neon Postgres
Admin console (/admin/*) ────────┘                                                   ├─→ Upstash Redis
                                                                                     └─→ Groq · Stability · Gemini · Cloudinary · Resend · FCM
```

The backend is the single source of truth. Both clients speak the same REST
contract (`web/src/lib/api.js` ↔ `mobile/src/services/api.js`); Socket.IO only
pushes changes, never replaces a REST read.

---

## 2. Data layer

**One pool, one module.** `backend/src/config/database.js` exports a single
`Pool` that every route and service requires. There is no ORM — queries are
hand-written parameterized SQL.

| Setting | Value | Why |
|---|---|---|
| `max` | 10 | Bounded so a burst can't exhaust Neon's connection limit |
| `idleTimeoutMillis` | 30 000 | Connections are released after 30s idle, so the pool doesn't pin Neon open |
| `connectionTimeoutMillis` | 30 000 | Tolerates a Neon cold start rather than failing the request |

Driver is `pg` by default, or `@neondatabase/serverless` over WebSockets when
`DB_OVER_WEBSOCKET=true`.

### Neon autosuspend — the contract

The production compute is **min 0.25 CU / max 2 CU with a 5-minute autosuspend**.
It scales to zero after 5 minutes with **no queries**; any query resets that
timer. This has a hard consequence for anything running on a schedule:

> **No recurring process may query Postgres more often than every 5 minutes.**
> A single periodic query — however cheap — pins the compute on 24/7 and bills
> CU-hours around the clock whether or not anyone is using the app.

The scheduler and health endpoints below are all designed around this rule.
Violating it is what caused the incident recorded in
[`audits/neon-compute-fix.md`](audits/neon-compute-fix.md).

**Cold start after genuine idle is expected and accepted.** The first query
after a suspend pays roughly 0.5–3s while the compute resumes;
`connectionTimeoutMillis` is set well above that so it surfaces as a slightly
slow first request, not an error.

> Neon is **shared between local and production**. A local `npm run dev` runs
> the same schedulers against the same database — so a forgotten local backend
> both mutates production data and keeps the compute awake.

---

## 3. Background jobs

Both schedulers are started from the `server.listen` callback in
`backend/src/server.js` and are wrapped in `try/catch` so a scheduler that fails
to start can never take the API down with it.

### Push campaigns — `services/pushScheduler.js`

Event-driven, not polled. The design has to satisfy four things at once:
exactly-once delivery across replicas, survival across restarts, prompt response
to admin edits, and near-zero idle database traffic.

```
boot ──→ arm()
          │  read push_config (1 query)
          │  compute the next due moment in IST
          └──→ setTimeout ──→ fire() ──→ runDailyIfDue() ──→ arm() ──→ …
                              (re-reads config fresh before every send)

  6h safety refresh ─→ arm()      admin saves schedule ─→ reschedule() ─→ arm()
```

| Concern | How it is handled |
|---|---|
| **Timezone** | All schedule maths happens in an IST-shifted domain (`istNow()`). Asia/Kolkata has no DST, so there is no spring-forward hour to fall into. |
| **Exactly-once across replicas** | `runLocked('push-daily', <IST date>)` — an atomic `INSERT … ON CONFLICT DO NOTHING` into `job_runs` (`utils/jobLock.js`). `last_run_date` is a cheap pre-filter, *not* the guard. |
| **Restart / deploy / crash** | Boot re-reads the config and re-arms. If the process was down over the send time it still sends, but only within a **1-hour catch-up window** — a "good morning" push eight hours late is worse than none. |
| **Config changes** | The admin `PUT /api/admin/push/config` calls `reschedule()` so the serving replica re-arms immediately; others heal on the 6h refresh. |
| **Stale timers** | Every fire re-reads the config, so a timer armed against an old schedule finds it isn't due, sends nothing, and re-arms correctly. Stale state can waste a wake-up; it cannot cause a wrong send. |
| **Failure** | A failed send releases the claim and re-arms on a **5-minute floor**, retrying inside the catch-up window. The floor is what stops a persistent failure becoming a tight re-fire loop. |
| **Enabled/disabled** | Disabled arms no timer at all — zero queries until it is re-enabled. |

Idle cost: roughly **5–12 queries/day** (boot + four 6-hour refreshes + the send
itself), against 1 440/day for the per-minute cron it replaced.

`sendCampaign()` is shared with the admin "send now" endpoint
(`POST /api/admin/push/campaigns/:id/send`), which is the mechanism for testing
delivery without waiting for the scheduled time.

### Top Dreams — `services/topDreamsScheduler.js`

`cron.schedule('30 3 * * *')` — one snapshot recompute daily at 03:30 IST, plus
a seed of the current period on boot. Daily is far outside the 5-minute window,
so it is not an autosuspend concern.

---

## 4. Health & monitoring endpoints

Split deliberately, because "is the process alive?" and "is the database
reachable?" have different answers, different consumers, and very different
costs on a database that bills for being awake.

| Endpoint | Touches Postgres | For |
|---|---|---|
| `GET /health` | **No** | Liveness. Railway, Cloudflare, uptime monitors — anything polling on a short interval. Returns `{status, timestamp, uptime}`. |
| `GET /health/db` | Yes (`SELECT 1`, 5s cap) | Readiness / deep check. 503 when Postgres is unreachable. Wakes Neon by design — **on demand or low-frequency alerting only, never a short-interval probe.** |
| `GET /api/status` | Cached | Maintenance-mode probe for the apps. Reads `app_settings` through `services/appSettings.js`, which caches in memory with a TTL, so client polling does not become database polling. Fails open. |

A restart won't fix a dead database, so liveness deliberately doesn't fail on
one — that's an alerting signal, which is what `/health/db` is for.

`railway.toml` sets no `healthcheckPath`; if one is configured in the Railway
dashboard it must point at `/health`.

Admin diagnostics (`/api/admin/system/*`, dashboard overview) run their own
`SELECT 1` latency probes, but only when an admin loads the page — no admin
screen polls them on a timer.

---

## 5. Client polling

Client intervals only run while an app is open, so they scale with real usage
rather than pinning the database 24/7.

| Where | Interval | Endpoint |
|---|---|---|
| `web/src/components/AppShell.jsx` | 30s | `/api/notifications/unread-count` (socket-first; poll is the fallback) |
| `web/src/components/AppShell.jsx` | 45s | `/api/coins/wallet` |
| `web/src/pages/Support.jsx` | 25s | Support thread, only while the page is open in human mode |
| `web/src/admin/pages/AdminSupportInbox.jsx` | 30s | Socket fallback, only while an admin has the inbox open |
| `web/src/components/MaintenanceScreen.jsx` | 15s | `/api/status` (cached), only while maintenance is active |

Neither client uses React Query or SWR — caching is the hand-rolled
stale-while-revalidate in `web/src/utils/dataCache.js` and
`mobile/src/hooks/useCachedData.js`.

---

## 6. Realtime

`backend/src/socket.js` — Socket.IO with rooms `user:<id>`, `admin:<id>`,
`staff`, fanned out via `emitToUser` / `emitToAdmin` / `emitToStaff`. Auth
accepts a user or admin JWT and queries the database **once per connection**, not
on a timer. Long-lived sockets hold an HTTP connection, never a pooled database
connection.

---

## 7. Rules for adding new scheduled work

1. Nothing recurring may hit Postgres more often than every 5 minutes — see §2.
2. Prefer *scheduling the next run* over polling to see whether it's time yet.
3. Cache configuration in memory; refresh it on change (or slowly), not on a tick.
4. Anything that sends to users goes through `runLocked()` so replicas can't double-send.
5. Always re-arm, including after failure — with a floor, so failure can't become a hot loop.
