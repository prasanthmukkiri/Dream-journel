# Hallune — Domain-Gated Launch Tasks

Everything here is **blocked on having a domain** — it can't be started until you
own one (or use a subdomain of the parent company's). Do these in order once the
domain is live.

> **Non-domain tasks live in [`PRODUCTION-READINESS.md`](PRODUCTION-READINESS.md)** —
> deploying to Railway, code hardening, migrations, FCM/EAS, etc. don't need a
> domain and can be done in parallel. This file is only the domain-dependent set.

_Last updated: 2026-07-19_

---

## 0. Get the domain

Two options:

- **Buy one (~$10/yr)** — Cloudflare Registrar (cheapest, integrates with step 3),
  Namecheap, or Porkbun. Names: `echodream.app`, `echodream.io`, `getecho.app`.
- **Use a subdomain of the parent company's domain** — e.g. `echo.parentcompany.com`
  (site) + `api.echo.parentcompany.com` (API). Ask whoever manages the company DNS to
  add the records. **Do not move the whole company domain to Cloudflare** — only
  delegate/point the subdomain. See [`CLOUDFLARE-SETUP.md`](CLOUDFLARE-SETUP.md).

> Below, `yourdomain.com` = whatever you land on. Convention: site = `yourdomain.com`,
> API = `api.yourdomain.com`.

---

## 1. Verify the domain in Resend  → unblocks real-user signup

Until this is done, `EMAIL_FROM=onboarding@resend.dev` only emails the account owner,
so **nobody else can sign up** (the OTP never arrives). This is the single biggest
thing the domain unblocks.

- Resend → **Domains → Add Domain** → enter your domain.
- Add the SPF / DKIM / DMARC records it shows, at your DNS.
- Wait for **Verified**.
- Set `EMAIL_FROM=no-reply@yourdomain.com` and `EMAIL_FROM_NAME=Hallune` in `backend/.env`
  **and** on Railway.
- Test: `cd backend && node database/test-email.js someone@gmail.com` → `{"sent":true}`.

## 2. Point the backend at the domain (Railway env)

- `FRONTEND_URL=https://yourdomain.com` — feeds the CORS allowlist; until it's the real
  site URL the browser blocks every API call.
- `APP_URL=https://api.yourdomain.com`
- Redeploy the backend.

## 3. Cloudflare + deploy the website on the domain

Full runbook: [`CLOUDFLARE-SETUP.md`](CLOUDFLARE-SETUP.md). In short:

- Add the domain (or delegate the subdomain) to Cloudflare; SSL → **Full (strict)**.
- Deploy the web to **Cloudflare Pages** (root `web`, build `npm run build`, output `dist`)
  with `VITE_API_URL=https://api.yourdomain.com`; attach the custom domain.
- Add `api.yourdomain.com` in Railway; add the **proxied** CNAME in Cloudflare so
  Cloudflare sits in front of the API (edge cache + DDoS + hides the Railway URL).
- _Code is already ready for this: rate limiters read `CF-Connecting-IP`, and the API
  URL is env-driven on both clients._

## 4. Google OAuth — production origins

- Google Cloud Console → OAuth client → add authorized JavaScript origin
  `https://yourdomain.com` and the redirect URI(s). Sign-in fails from the new domain
  until these are added.

## 5. Mobile app → point at the API domain, then rebuild

- Set `mobile/app.json` → `expo.extra.API_URL=https://api.yourdomain.com`.
- The URL is **baked into the APK at build time**, so set it **before** the EAS build.
  (The EAS build itself is in PRODUCTION-READINESS.md — not domain-gated.)

## 6. Razorpay — Live keys (needs business/domain verification)

- Razorpay KYC verifies your real business **website/domain** before granting Live keys.
- After approval, set Live `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` on Railway.
- _(The webhook route itself only needs a public URL — Railway works — so it's in
  PRODUCTION-READINESS.md, not here.)_

## 7. Privacy policy on the domain + Play Data Safety

- Privacy policy URL: `https://yourdomain.com/api/legal/privacy` (the endpoint exists;
  the domain just makes it a real, branded URL for the Play listing).
- Play Console → **Data Safety** form references this URL.
- Update app branding/store listing to the domain where relevant.

---

## Order

1. Get domain → 2. Resend verify (unblocks signup) → 3. FRONTEND_URL/APP_URL on Railway
→ 4. Cloudflare + web deploy → 5. Google OAuth origins → 6. app.json API_URL + rebuild
→ 7. Razorpay live keys → 8. privacy URL + Data Safety.

Once the domain work is done, the only launch step left is the Play **closed test**
(~14 days) — which needs the EAS build from PRODUCTION-READINESS.md.
