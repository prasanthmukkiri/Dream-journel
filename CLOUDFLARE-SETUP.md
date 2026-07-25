# Putting Cloudflare in front of Hallune

Free edge caching, DDoS protection, WebSocket-safe, and a real domain that hides
the Railway URL. This is an **account + DNS** task — it can't be done from code.
The code side (real-client-IP handling, env-driven API URLs, CORS from env) is
already done. Follow the steps below in order.

---

## What you need first (blocks everything else)

1. **A domain** (~$10/yr). Cheapest + simplest is **Cloudflare Registrar** itself
   (then step 2's nameserver dance is automatic). Namecheap / Porkbun also fine.
2. **The backend deployed to Railway** and reachable at a public URL
   (right now `echo-dream.up.railway.app` is down — bring it up first).
3. **The website deployed.** The natural free choice is **Cloudflare Pages**
   (step B). It can also live on Vercel/Netlify and still be proxied by Cloudflare.

> Pick a domain, e.g. `echodream.app`. Below, replace `yourdomain.com` with it.
> Convention used here: site = `yourdomain.com`, API = `api.yourdomain.com`.

---

## A. Add the domain to Cloudflare

1. Create a free account at cloudflare.com → **Add a site** → enter your domain.
2. Cloudflare shows **2 nameservers**. Set them at your registrar.
   (If you bought the domain *through* Cloudflare Registrar, skip this — it's automatic.)
3. Wait until the site status is **Active** (minutes to a few hours).
4. **SSL/TLS → Overview → set mode to `Full (strict)`.** Railway serves valid TLS,
   so this is correct and secure. (Leaving it on "Flexible" causes redirect loops.)

---

## B. Deploy the website to Cloudflare Pages

1. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git** →
   pick the `Dream-journel` repo.
2. **Build settings:**
   - Root directory: `web`
   - Build command: `npm run build`
   - Build output directory: `dist`
3. **Environment variables** (Pages → Settings → Environment variables):
   - `VITE_API_URL=https://api.yourdomain.com`
   - `VITE_GOOGLE_CLIENT_ID=…` (same value already in `web/.env`)
   - `VITE_MAPBOX_TOKEN=…` (same public `pk.` token already in `web/.env`)
4. Pages → **Custom domains** → add `yourdomain.com` and `www.yourdomain.com`.
   SPA fallback routing works out of the box on Pages — no extra config.

---

## C. Put Cloudflare in front of the API (Railway origin)

1. **Railway** → backend service → **Settings → Networking → Custom Domain** →
   add `api.yourdomain.com`. Railway shows a target value (its edge host).
2. **Cloudflare → DNS →** add a record:
   - Type: `CNAME`, Name: `api`, Target: your Railway host, **Proxy: ON** (orange cloud).
   - The orange cloud is literally "Cloudflare is now in front." Leave it grey until
     Railway shows the custom domain **verified**, then flip it on — otherwise SSL errors.
3. WebSockets (Socket.IO / realtime) work through Cloudflare's proxy automatically —
   nothing to toggle.

---

## D. Point everything at the new domain (env vars)

| Where | Variable | Value |
|---|---|---|
| **Railway** (backend) | `FRONTEND_URL` | `https://yourdomain.com` |
| **Railway** (backend) | `APP_URL` | `https://api.yourdomain.com` |
| **Cloudflare Pages** (web) | `VITE_API_URL` | `https://api.yourdomain.com` |
| **`mobile/app.json`** → `expo.extra.API_URL` | | `https://api.yourdomain.com` — then rebuild the APK |

Notes:
- The CORS allowlist already reads `FRONTEND_URL`, so setting it is all that's needed
  to let the site talk to the API.
- The API URL is env-driven on **both** clients (already wired). Web picks it up on the
  next Pages build; **mobile bakes it into the APK at build time**, so set `app.json`
  **before** running `eas build` / `expo run:android`.
- Also update Google OAuth authorized origins/redirects to the new domain, and (separately)
  verify the domain in Resend so real users get emails.

---

## E. Cloudflare settings worth setting

- **SSL/TLS:** `Full (strict)` (step A4).
- **Caching:** the API is almost entirely private/authenticated — Cloudflare won't cache
  those responses (it skips anything with cookies/authorization), so no config needed and
  nothing risky gets cached. The real caching win is the **web static assets on Pages**,
  which is automatic. Images are already served by Cloudinary's own CDN.
- **Security:** the free DDoS/WAF protection is on by default. Nothing to buy.

---

## Already handled in code (so you don't have to)

- **Real client IP behind the proxy** — rate limiters now read `CF-Connecting-IP`
  (`backend/src/middleware/rateLimiter.js`). Without this, everyone would share one
  Cloudflare-edge rate-limit bucket. It's a no-op until Cloudflare is added.
- **Env-driven API URL** on web (`VITE_API_URL`) and mobile (`expo.extra.API_URL`).
- **CORS allowlist** reads `FRONTEND_URL`.

---

## Order of operations (checklist)

1. [ ] Buy domain
2. [ ] Bring the Railway backend up; confirm `https://<railway-url>/health` → `{"status":"ok"}`
3. [ ] Add domain to Cloudflare, set nameservers, wait for **Active**, SSL → Full (strict)
4. [ ] Deploy web to Cloudflare Pages with `VITE_API_URL` set; add custom domain
5. [ ] Add `api.yourdomain.com` in Railway; add the proxied CNAME in Cloudflare
6. [ ] Set `FRONTEND_URL` / `APP_URL` on Railway; redeploy
7. [ ] Set `app.json` `API_URL`, rebuild the APK
8. [ ] Test: site loads over `https://yourdomain.com`, login works, realtime works
