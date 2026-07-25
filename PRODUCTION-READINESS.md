# Hallune — Production Readiness Analysis

A complete, code-grounded audit of what stands between "works on my machine" and
"safe for real users." Ranked so you always do the highest-leverage thing next.
Status as of this review.

Legend: 🔴 blocker (do before launch) · 🟠 high (security/reliability) ·
🟡 medium (scale/ops/quality) · ✅ already solid · 🌐 needs the domain.

> **Domain-gated tasks** (Resend verify, `FRONTEND_URL`, Cloudflare, web custom domain,
> Google OAuth origins, Razorpay live keys, privacy URL) are tracked separately in
> [`TO-DO-LIST.md`](TO-DO-LIST.md) and marked 🌐 below — they can't start until you have
> a domain. Everything else here can be done in parallel, now.

---

## ✅ What's already production-grade (verified)

Don't re-do these — they're done and tested.

- **SQL injection:** every query parameterized; dynamic SQL uses hardcoded column
  whitelists. Clean.
- **Auth:** bcrypt (cost 12), JWT access (1h) + refresh (30d, multi-device), admin
  TOTP 2FA, admins checked before users at login.
- **Access control:** role matrix (superadmin / manager / support) enforced
  **server-side**, verified with 32 live checks.
- **Coin economy:** immutable ledger + wallet, idempotent credits, atomic daily AI
  quota, coin-gated generation. Money paths are sound.
- **DB indexes:** hot columns (dreams by user/created/public, comments, messages,
  notifications) are all indexed. Feed queries won't table-scan.
- **Edge hardening:** helmet, CORS allowlist (function, not `*`), 12MB body cap,
  per-route rate limits (now Cloudflare-real-IP aware), TLS `rejectUnauthorized`.
- **Media:** Cloudinary with on-the-fly thumbnails (~70% feed bandwidth cut).
- **Secrets:** `.env` + firebase key gitignored; none hardcoded in source.
- **Scale-out groundwork:** Socket.IO Redis adapter + Postgres job-locks built;
  Neon pooler wired locally.

---

## 🔴 BLOCKERS — nothing works for real users until these are done

1. **Backend isn't deployed.** `echo-dream.up.railway.app` is fully down. Both apps
   point at it. This is the #1 blocker — nothing else matters until it's live.
2. **Website isn't deployed** anywhere (only runs locally).
3. **`COINS_DEV_PURCHASES=true` is in `.env`.** This grants **free coins** and is only
   neutralized by `NODE_ENV=production`. If it reaches Railway, your revenue model is
   bypassable. On Railway: set `NODE_ENV=production` and **omit** this variable entirely.
4. 🌐 **Resend is in test mode** (`EMAIL_FROM=onboarding@resend.dev`) — it only emails the
   account owner, so **nobody else can sign up** (OTP never arrives). Verify a domain in
   Resend and change `EMAIL_FROM`.
5. **Use the read/write Redis token in Railway.** ✅ Fixed in local `backend/.env` this
   session (swapped read-only `ggAA…` → read/write `gQAA…`). ⚠️ **Railway is a separate
   environment with its own copy** — when the backend is deployed, its
   `UPSTASH_REDIS_REST_TOKEN` must be the `gQAA…` (read/write) token, or login 500s for
   everyone. This is a deploy-time check, not a code change.
6. **Run the new migrations on prod DB** (at minimum: `migrate_ai_daily_usage`,
   `migrate_coin_config`, `migrate_job_runs`, plus any others not yet applied). Idempotent.
7. 🌐 **`FRONTEND_URL` is a placeholder** (`https://your-expo-app-url…`). It feeds the CORS
   allowlist — until it's the real site URL, the browser blocks every API call.

---

## 🟠 HIGH — security, correctness, reliability

8. **Legacy `POST /api/dreams` generates AI images with NO vision moderation.** The live
   path (`/api/posts`) moderates images; this older route doesn't, yet any authenticated
   user can call it with `isPublic:true`. That's Play-policy + legal liability for public
   UGC. **Fix:** delete the route, or add the same `isImageSafe` check.
9. 🌐 (live keys) **Razorpay: test keys + no webhook.** `RAZORPAY_WEBHOOK_SECRET` is empty. Coins are
   credited from the browser callback only — if the browser dies right after paying, the
   user is **charged and gets nothing**. Add the server-to-server webhook (verifier is
   already written) and switch to live keys after KYC.
10. **`/health` is shallow** — returns `ok` even if the database is down. Railway,
    Cloudflare, and any uptime monitor will think a broken backend is healthy. Make it
    run a quick `SELECT 1` and report DB/Redis status.
11. **No graceful shutdown.** Railway sends `SIGTERM` on **every deploy**; without a
    handler, in-flight requests are killed and DB connections aren't drained. Add a
    `SIGTERM` handler that `server.close()`s and `pool.end()`s.
12. **No `uncaughtException` / `unhandledRejection` handlers.** A stray promise rejection
    can crash or wedge the process; Sentry catches route errors but not these. Add
    top-level handlers that log to Sentry and exit cleanly (let Railway restart).
13. **Push notifications aren't set up** (no Firebase FCM key, no `google-services.json`,
    no EAS `projectId`). In-app notifications work; background/closed-app push won't
    deliver until FCM is configured and a real EAS build is made.
14. **Set the Neon pooler on Railway.** Done in local `.env`; production `DATABASE_URL`
    still needs the `-pooler` host before running multiple instances.

---

## 🟡 MEDIUM — scale, ops, quality

15. **Logs go to console only** (Winston has just a Console transport). After a restart,
    history is gone — hard to debug a production incident. Add a file/rotating transport
    or ship to a log service. (Sentry covers errors, not general logs.)
16. **No automated tests / CI.** One mobile theme test, no backend suite, no GitHub
    Actions. Every change is hand-verified. A small suite over the money + auth paths +
    a CI workflow would catch regressions before they ship.
17. **Presence is per-instance.** The online/offline dot reads a local map; with 2+
    instances it shows some users offline incorrectly. Cosmetic, but fix before scaling out.
18. **AI generation runs in the request path** (no queue). A slow Stability call ties up
    a web worker. At real traffic, move it to a job queue (BullMQ on Redis) and deliver
    via socket when ready.
19. **Sentry needs org/project config** (a warning already shows at boot). Finish the
    setup so releases/source maps resolve.
20. **DB backup / recovery:** confirm Neon's point-in-time restore is on the plan you'll
    use, and know how to restore. Don't discover this during an incident.
21. 🌐 **Cloudflare** in front (edge cache + DDoS + real domain) — see `CLOUDFLARE-SETUP.md`.
    Needs a domain first.

---

## 📋 Launch process (Play Store)

- Verify a domain in Resend; set `EMAIL_FROM`.
- Google OAuth: add the production origins/redirect URIs.
- EAS production build → AAB; Play Console **Data Safety** form; privacy-policy URL
  (`/api/legal/privacy` already exists).
- Closed test with ~12 testers, ~14 days, before production access (new dev accounts).

---

## Suggested order

1. Deploy backend to Railway with correct env (`NODE_ENV=production`, RW Redis token,
   **no** `COINS_DEV_PURCHASES`, pooler `DATABASE_URL`) → `/health` returns ok.
2. Run prod migrations.
3. Add graceful shutdown + process error handlers + deep health check (small code, high value).
4. Close the legacy-route moderation hole.
5. Domain → Resend verify → deploy web → set `FRONTEND_URL` → Cloudflare.
6. Razorpay webhook + live keys; FCM + EAS build; then closed test.
