# Deploy the Hallune backend to Railway

Step-by-step for **this** repo. The code is already Railway-ready
(`backend/railway.toml`, `start` script, respects Railway's `PORT`). You do NOT
need a domain for this — Railway gives a free `*.up.railway.app` URL.

_The only things unique to this repo: set Root Directory to `backend`, and set
env vars in the Railway UI (never from a committed file — `.env` is gitignored)._

---

## 1. Create the service

1. Go to **railway.com** → **Login with GitHub** (the `prasanthmukkiri` account —
   the one that owns the repo; use an established account, not a fresh one).
2. **New Project → Deploy from GitHub repo → `Dream-journel`.**
3. Railway starts a first build — it will likely **fail**, because the repo root
   has `backend/`, `web/`, and `mobile/`. That's expected; fix it in step 2.

## 2. Point Railway at the backend folder (the one required setting)

Service → **Settings → Source / Build**:
- **Root Directory:** `backend`

That makes Railway read `backend/railway.toml`, run nixpacks on `backend/`, and
start `node src/server.js`. Redeploy after setting it.

## 3. Set environment variables

Service → **Variables** → add each of these. Copy the **values** from your local
`backend/.env` (they're not in git). Grouped by need:

**Required — the app won't run without these:**
```
NODE_ENV=production
DATABASE_URL          ← your Neon URL, the -pooler host (already set locally)
UPSTASH_REDIS_REST_URL
UPSTASH_REDIS_REST_TOKEN   ← the READ/WRITE token (gQAA…), NOT the read-only ggAA…
JWT_ACCESS_SECRET
JWT_REFRESH_SECRET
GROQ_API_KEY
GEMINI_API_KEY
STABILITY_API_KEY
CLOUDINARY_CLOUD_NAME
CLOUDINARY_API_KEY
CLOUDINARY_API_SECRET
GOOGLE_WEB_CLIENT_ID
RESEND_API_KEY
EMAIL_FROM              ← onboarding@resend.dev for now (only emails you until domain)
EMAIL_FROM_NAME=Hallune
```

**Recommended:**
```
SENTRY_DSN             ← error monitoring
STABILITY_MODEL=sd3.5-large
```

**Add later (domain-gated / optional):**
```
FRONTEND_URL           ← your site URL once deployed (feeds CORS). See TO-DO-LIST.md
APP_URL                ← https://<your railway url> for now
RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET / RAZORPAY_WEBHOOK_SECRET   ← for payments
FIREBASE_SERVICE_ACCOUNT_B64   ← base64 of the firebase key, for push
```

**🔴 DO NOT ADD:**
- `COINS_DEV_PURCHASES` — grants free coins. Its absence + `NODE_ENV=production` is
  what keeps the coin economy real.
- `DB_OVER_WEBSOCKET` — leave unset (direct pooler connection).

> `PORT` is set by Railway automatically — do not add it.

## 4. Deploy & verify

After variables are set, Railway redeploys. Then:
- Service → **Settings → Networking → Generate Domain** → gives you
  `https://<something>.up.railway.app`.
- Test: open `https://<that-url>/health` → should return
  `{"status":"ok","db":"ok"}`. If `db` says `down`, the `DATABASE_URL` is wrong.

## 5. Database — one decision

Your local `DATABASE_URL` points at Neon `ep-red-fog-ao532g6r`.

- **If you use that same Neon URL in Railway** → migrations are already applied and
  the seeded content (60 dreams, personas, comments) is already there. Nothing more
  to run. (Simplest — fine for launch.)
- **If you create a separate prod Neon database** → run the migrations against it:
  ```powershell
  $env:DATABASE_URL="<prod Neon pooler URL>"
  cd backend/database
  node migrate.js ; node migrate_feed.js ; node migrate_map.js ; node migrate_admin.js
  node migrate_coins.js ; node migrate_coin_config.js ; node migrate_ai_daily_usage.js
  node migrate_job_runs.js ; node migrate_top_dreams.js ; node migrate_saved_posts.js
  # (all migrations are idempotent — safe to run all of them)
  ```
  Then optionally seed: `node database/seed_dreams.js && node database/seed_comments.js`.

## 6. Create your real super-admin (on whichever DB prod uses)

```
cd backend/database
node create_admin.js <username> <email> <password> superadmin
```

## 7. Point the apps at it (only if the URL changed)

The apps currently expect `echo-dream.up.railway.app`. If your new Railway URL is
different:
- **Web:** `web/.env` → `VITE_API_URL=https://<new-url>` (rebuild)
- **Mobile:** `mobile/app.json` → `expo.extra.API_URL=https://<new-url>` (rebuild APK)

Both are env-driven, so it's a config change, not a code change.

---

## After this

The backend is live and testable on the Railway URL. What's still domain-gated
(Resend for real-user email, the website deploy, Cloudflare) is in
[`TO-DO-LIST.md`](TO-DO-LIST.md). Non-domain items are in
[`PRODUCTION-READINESS.md`](PRODUCTION-READINESS.md).
