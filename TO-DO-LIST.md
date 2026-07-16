# ECHO — Launch To-Do List

These are the remaining tasks to take ECHO to a Google Play closed test and launch.
The app code is done and tested; everything below is infrastructure/account setup
that needs your credentials. Work top to bottom.

_Last updated: 2026-07-12_

---

## 💳 PAYMENTS (web coins via Razorpay)
The web Razorpay checkout is **built & tested** (order → modal → signature-verified, idempotent credit). Remaining for production:

- [ ] **Razorpay webhook (reliability safety net).** Today coins are credited from the **browser callback** after payment. If the browser dies/loses network right after paying, money is taken but coins may not credit. A **server-to-server webhook** (`POST /api/coins/razorpay/webhook`, `payment.captured`) fixes this — Razorpay calls our server directly, browser-independent; idempotent with the existing receipt lock so it never double-credits. **Needs a public URL** (works on Railway; not localhost) → wire up at deploy time. The signature verifier (`verifyWebhookSignature`) is already written; just add the route + set `RAZORPAY_WEBHOOK_SECRET` and register the URL in the Razorpay dashboard.
- [ ] **Switch to Live keys + KYC.** Replace the test `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET` with **Live** keys (after Razorpay business KYC + verifying the real domain). Set them as Railway env vars, never in committed files.
- [ ] **(Minor) Free-image-quota race.** The free-daily-image check counts past dreams then generates; two near-simultaneous requests could each pass the check and yield a couple extra *free images* beyond the daily cap (not free *coins* — bounded, low severity). Make it atomic later (e.g. a per-day usage row with a unique constraint) if abuse is seen.

---

## 🔐 SECURITY — TOP PRIORITY (before public launch)
From the full security review. Ranked by severity.
**#1, #2, #5 are deferred to production time** (do them as part of the launch checklist, not now).

- [ ] **🔴 #1 — AI image/video moderation.** Generated images go **public unscanned** — only the *text prompt* is moderated (`isTextSafe`). A crafted prompt can still produce harmful/illegal imagery, then hosted on Cloudinary + served to everyone. Add a vision-moderation pass before any generated image becomes public. (Legal + Play-policy liability for public UGC.)
- [ ] **🔴 #2 — Lock the production environment.** Guarantee prod runs `NODE_ENV=production` and **never** ships `COINS_DEV_PURCHASES`. That dev flag grants **FREE coins** and is only disabled by `NODE_ENV=production`. If misconfigured → unlimited free coins (revenue bypass). Remove `COINS_DEV_PURCHASES` from every prod env.
- [ ] **🟠 #5 — Production secrets in Railway env only (never in files/commits).** Set as Railway Variables: `FIREBASE_SERVICE_ACCOUNT_B64` (base64 of the firebase key — **push won't deliver in prod without it**), `SENTRY_DSN`, plus all keys in section 3 below. `firebase-service-account.json` and `.env` are gitignored — keep them out of any commit.
- [x] **✅ #3 — Firebase service-account key rotated.** Leaked key deleted in Google Cloud; new key (`…d3405937bcd0`) in use. **DONE.**
- [x] **✅ #4 — Admin/super-admin 2FA (TOTP).** Authenticator-app second factor for all admin accounts. Enable in Admin → Profile → *Two-factor authentication* (scan QR, confirm code). Once on, login requires the 6-digit code. No SMS/domain needed. Backend `otplib`+`qrcode`; secret stored per-admin, wiped on disable. End-to-end tested (14/14). **DONE.**

---

## ✅ Already done (no action needed)
- Email verification, comments, AI moderation, forgot-password — implemented & smoke-tested.
- Email delivery wired via **Resend** (provider-agnostic; Brevo/SendGrid also supported).
  - `RESEND_API_KEY` and `EMAIL_FROM=onboarding@resend.dev` are in `backend/.env`.
  - Verified working: a test email delivered successfully to `prasanthnaidu0987@gmail.com`.
- Backend security hardening: DB SSL validation, SecureStore tokens, refresh-token rotation,
  1h access tokens, JWT secrets rotated locally.

---

## 1. Buy a domain  ⏳ BLOCKER for emailing real users
- The Resend test sender (`onboarding@resend.dev`) only delivers to your own Resend
  signup email (`prasanthnaidu0987@gmail.com`). Real testers/users get nothing until a
  domain is verified.
- Buy a cheap domain (~$10/yr): **Cloudflare** (cheapest DNS), Namecheap, or Porkbun.
- Suggested names: `echodream.app`, `echodream.io`, `getecho.app`.
- You also need this domain for the privacy-policy URL and app branding.

## 2. Verify the domain in Resend
- Resend → **Domains → Add Domain** → enter your domain.
- Add the SPF / DKIM / DMARC DNS records it shows, at your registrar.
- Wait for status **Verified**.
- Change `EMAIL_FROM` to e.g. `no-reply@yourdomain.com` (in `backend/.env` and on Railway).
- Test:  `cd backend && node database/test-email.js someone@gmail.com`  → expect `{"sent":true}`.

## 3. Set Railway environment variables (production backend)
In Railway → backend service → **Variables**, set every key from `backend/.env.example`:
- `NODE_ENV=production`, `PORT=5000`
- `DATABASE_URL` (Neon, keep `?sslmode=require`)
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`
- `GROQ_API_KEY`, `GEMINI_API_KEY`, `STABILITY_API_KEY`
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- `GOOGLE_WEB_CLIENT_ID`
- `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_FROM_NAME=ECHO`
- `FRONTEND_URL`, `APP_URL`, `PRIVACY_CONTACT`
- (`TWILIO_*` optional — only if enabling phone OTP)

Verify: `curl https://echo-dream.up.railway.app/health` → `{"status":"ok"}`.

## 4. Run migrations on the production database (once)
From your machine, pointed at the PROD Neon URL:
```powershell
$env:DATABASE_URL="<prod Neon URL>?sslmode=require"
cd backend/database
node migrate_feed.js          # pgvector, feed/embedding columns, signal tables
node migrate_map.js           # lat/lng, connections table
node migrate_username.js      # username_canonical + username_changed_at (look-alike + once-a-month rules)
node migrate_admin.js         # admins, app_settings, ratings, bug_reports, support/staff chat + user ban/ai-limit columns
node migrate_broadcasts.js    # broadcasts history table (owner announcements)
node migrate_push.js          # expo_push_token + push_enabled columns (push notifications)
node migrate_admin2.js        # admin_audit_log table + reports.comment_id (audit log + comment moderation)
node migrate_prefs.js         # public_profile / show_in_feed / allow_matches / push_enabled (privacy toggles)
node migrate_management.js    # internal_messages + staff_reports (management team console + internal chat/tasks)
node backfill_embeddings.js   # embed existing public dreams

# Create your real admin account(s) on prod (NOT the dev test one):
node create_admin.js <username> <email> <password> superadmin
```
- Idempotent (safe to re-run).
- **Do NOT** run `seed_map.js` on prod (demo data only).

## 4b. Push notifications — Firebase (FCM) setup (free; needed for push to deliver)
Push code is built and works, but only delivers from a real native build with FCM:
- Create a Firebase project (free) → add an Android app with package `app.echodream`.
- Download `google-services.json` and either commit it or let EAS manage the FCM key
  (`eas credentials` → Android → set up FCM V1).
- Ensure the app has an EAS `projectId` (added automatically on first `eas build`).
- Push is free to send (Expo Push API + FCM have no per-message cost).
- Until this is done, in-app notifications still work; only background/closed-app push waits.

## 5. EAS build (Android App Bundle for Play Store)
```bash
cd mobile
eas login
eas build -p android --profile production
```
- Let EAS manage the upload keystore — **do not lose it**.
- Bump `versionCode` in `mobile/app.json` for every upload.

## 6. Play Console — Data Safety form
Declare honestly:
- Collected: email, audio (recordings), location (optional), user content (dreams/comments), photos (avatars).
- Encrypted in transit (TLS, `rejectUnauthorized:true`).
- Deletion supported: `DELETE /api/users/account`.
- Privacy policy URL: `https://<your-domain-or-railway>/api/legal/privacy`.

## 7. Closed test
- Play Console → **Testing → Closed testing** → create track → upload the `.aab`.
- Add ~12 tester emails; Google requires the test to run ~14 days before production access
  (new personal developer accounts).
- Until the domain is verified (steps 1–2), you can only test solo with
  `prasanthnaidu0987@gmail.com`.

---

## Optional / nice-to-have later
- [ ] **Persist backend logs to disk.** Winston currently logs to the **console only** (`backend/src/config/logger.js` has just a `Console` transport), so backend logs aren't kept anywhere durable — they vanish on restart. Add file transports (`backend/logs/app.log` + a separate `error.log`), ideally rotating (`winston-daily-rotate-file`), so logs survive restarts and are grep-able. Sentry already captures errors remotely; this is for local/self-hosted log history. (~5-line change.)
- Decide whether to rotate 3rd-party API keys (only needed if any were exposed —
  you said they weren't). JWT secrets + DB password are the highest-value if ever in doubt.
- Implement OTP delivery for phone (Twilio) or hide phone-OTP options in the UI.
- Add a real custom domain for the backend instead of the `*.up.railway.app` URL.
