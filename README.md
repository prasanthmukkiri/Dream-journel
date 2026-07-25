# Hallune — Dream Journal & Social Network

> Speak your dream. Hallune transcribes it, an AI interprets it, paints it, and drops it onto a living world map where you meet the people who dreamt the same thing.

Hallune is a full-stack, cross-platform (iOS · Android · Web) social app built around AI dream capture. A user records a dream by voice; the backend transcribes it, analyses its symbols/emotions/themes, generates an image of the dream, and publishes it to a social feed, a geolocated world map, and a similarity-based matching engine. A coin economy gates AI generation, with payments via in-app purchase (mobile) and Razorpay (web).

**Repository:** `Dream-journel` (private) · **App name:** Hallune · **Package:** `app.echodream`

---

## Table of contents
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Features implemented](#features-implemented)
- [Project structure](#project-structure)
- [Local development](#local-development)
- [Environment variables](#environment-variables)
- [Security](#security)
- [Roadmap / pending work](#roadmap--pending-work)

---

## Architecture

```
┌─────────────────────────────┐        HTTPS / WebSocket        ┌──────────────────────────────┐
│   mobile/  (Expo RN 0.76)    │  ───────────────────────────▶  │   backend/  (Node + Express)  │
│   iOS · Android · Web        │  ◀───────────────────────────  │   REST API + Socket.IO        │
│   React Navigation, Sentry   │                                 └───────────────┬───────────────┘
└─────────────────────────────┘                                                 │
                                                                                 │
   ┌───────────────┬───────────────┬───────────────┬───────────────┬────────────┴──────────────┐
   │  PostgreSQL   │  Upstash      │  Cloudinary   │  Groq / Gemini │  Firebase   Razorpay/IAP   │
   │  (Neon +      │  Redis        │  media (img/  │  Stability AI  │  Admin      + Resend email  │
   │   pgvector)   │  cache/limits │  audio)       │  (AI pipeline) │  (FCM push)                 │
   └───────────────┴───────────────┴───────────────┴───────────────┴─────────────────────────────┘
```

**The AI dream pipeline:** voice recording → **Groq Whisper** (`whisper-large-v3-turbo`) transcription → **Llama 3.3 70B** analysis (symbols, emotions, themes, mood, visual prompt, title) → **Stability AI / Gemini** image generation → text moderation → Cloudinary hosting → published to feed / map / matching (via **pgvector** embeddings).

---

## Tech stack

### Mobile (`mobile/`)
- **Expo SDK 52**, **React Native 0.76.7**, React 18.3
- **React Navigation** (stack + bottom tabs)
- **react-native-web** — same codebase ships as the web app
- `expo-av` (audio recording), `expo-location` + `react-native-maps` (world map), `expo-image-picker`, `expo-notifications` (push), `expo-secure-store` (token storage)
- **Socket.IO client** (real-time chat/presence)
- **react-native-iap** (mobile purchases) + **Razorpay** web checkout
- `@react-native-google-signin` (Google auth), **Sentry** (crash reporting)

### Backend (`backend/`)
- **Node ≥18**, **Express 4**, **Socket.IO 4** (real-time)
- **PostgreSQL** (Neon) with **pgvector** for embedding similarity
- **Upstash Redis** (caching, rate limiting)
- **JWT** auth (1h access + rotating refresh tokens), **bcrypt**, **helmet**, **express-rate-limit**, **express-validator**
- AI: **Groq SDK** (Whisper + Llama), **Google Generative AI** (Gemini), **Stability AI**, OpenAI-compatible embeddings
- **Cloudinary** (image/audio storage), **Firebase Admin** (FCM push)
- **Razorpay** (payments), **Resend** (email; Brevo/SendGrid compatible), **Twilio** (optional phone OTP)
- **otplib** + **qrcode** (admin TOTP 2FA), **node-cron** (push scheduler), **Winston** + **Sentry** (logging)

---

## Features implemented

### Core experience
- 🎙️ **Voice dream capture** → AI transcription, analysis (symbols/emotions/themes/mood/title) and **AI-generated dream image**
- 📓 **Dream journal** — personal history of recorded dreams and their interpretations
- 🌍 **World map** — dreams geolocated as glowing points; discover dreams near you
- 🔗 **Dream matching** — pgvector similarity connects people who dreamt about the same things
- 🤝 **Connections / follow** system with follow lists

### Social
- 📰 **Feed** — posts, "For You" ranking, trending
- ✍️ **Create post**, post detail, threaded **comments**, **voting**
- 🔎 **Search** (users & content)
- 👽 **Reddit dream feed** integration
- 💬 **Real-time chat** — Socket.IO messaging with typing/presence
- 🔔 **Notifications** — in-app + background **push** (Expo + FCM)

### Accounts & profile
- 🔐 **Auth** — email/password, **Google Sign-In**, email verification, forgot/reset password, complete-profile flow
- 👤 **Profile** — view/edit, avatars, other-user profiles
- ⚙️ **Settings** with **privacy toggles** (public profile, show-in-feed, allow-matches, push)
- 🛡️ Refresh-token rotation, SecureStore token storage, account deletion (`DELETE /api/users/account`)

### Coin economy & payments
- 🪙 **Coins** gate AI generation, with **free daily image quota**
- 🛒 **Coin store**, **transaction history**
- 💳 **Payments** — in-app purchase (mobile) + **Razorpay web checkout** (signature-verified, idempotent credit)

### Admin & moderation consoles
- 🧰 **Admin console** — dashboard, analytics, moderation, staff management, services health, **push campaigns**, internal chat
- 🗂️ **Management console** — dashboard, user management, internal chat/tasks
- 🚦 **AI + manual moderation** — text safety checks, reports, user bans, per-user AI limits
- 🔒 **TOTP 2FA** for all admin/super-admin accounts (authenticator app, QR onboarding)
- 🛠️ **Maintenance mode** gate (auth/admin routes stay live)
- 📜 Legal endpoints (privacy policy served from the API)

---

## Project structure

```
Hallune-DREAM/
├── mobile/                     # Expo React Native app (iOS · Android · Web)
│   ├── App.js, index.js
│   ├── app.json                # Expo config (name, permissions, plugins)
│   ├── eas.json                # EAS build profiles
│   ├── android/                # Native Android project (RN)
│   └── src/
│       ├── components/         # DreamCard, PostCard, CommentThread, WebFrame, …
│       ├── screens/            # RecordDream, WorldMap, Matches, Chat, CoinStore, …
│       │   ├── admin/          # Admin console screens
│       │   └── management/     # Management console screens
│       ├── navigation/         # AppNavigator
│       ├── services/           # api, socket, googleAuth, billing, razorpayCheckout
│       ├── hooks/              # useAuth
│       └── utils/              # theme, push, haptics, location, tokenStore
│
├── backend/                    # Node + Express API
│   ├── src/
│   │   ├── server.js           # app entry (helmet, CORS, rate limit, routes)
│   │   ├── socket.js           # Socket.IO real-time layer
│   │   ├── routes/             # auth, dreams, posts, users, messages,
│   │   │                       #   notifications, connections, coins, admin, app, legal
│   │   ├── services/           # aiService, embeddingService, matchingService,
│   │   │                       #   coinService, pushService, razorpay, emailService, …
│   │   ├── middleware/         # auth, adminAuth, rateLimiter, maintenance, errorHandler
│   │   └── config/             # database, redis, cloudinary, firebase, sentry, logger
│   ├── database/               # migrations + seed/admin/maintenance scripts
│   └── .env.example            # required env vars (template)
│
├── package.json                # root: concurrently runs backend + mobile
└── .gitignore
```

---

## Local development

**Prerequisites:** Node ≥18, npm, an Expo-compatible environment. You also need the service credentials listed under [Environment variables](#environment-variables).

```bash
# 1. Install all dependencies (root + backend + mobile)
npm run install:all

# 2. Create backend/.env from the template and fill in your keys
cp backend/.env.example backend/.env      # then edit

# 3. Run backend migrations against your database (from backend/database)
#    e.g. node migrate_feed.js && node migrate_map.js && node migrate_admin.js ...

# 4. Start backend + mobile together (kills stale ports first)
npm start
```

Individual processes:

```bash
npm run backend      # backend only (nodemon)
npm run mobile       # Expo (mobile) only, port 8082

# From mobile/ :
npm run android      # native Android build
```

> **Note (Windows/Metro):** after editing mobile source, restart Metro to pick up changes reliably.

---

## Environment variables

All backend secrets live in `backend/.env` (gitignored). The complete list is in **`backend/.env.example`**. Key groups:

| Group | Variables |
|---|---|
| Core | `NODE_ENV`, `PORT`, `FRONTEND_URL`, `APP_URL` |
| Database / cache | `DATABASE_URL` (Neon, `?sslmode=require`), `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` |
| Auth | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `GOOGLE_WEB_CLIENT_ID` |
| AI | `GROQ_API_KEY`, `GEMINI_API_KEY`, `STABILITY_API_KEY` |
| Media | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` |
| Email | `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_FROM_NAME` |
| Payments | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` |
| Push (prod) | `FIREBASE_SERVICE_ACCOUNT_B64` (base64 of the service-account JSON) |
| Monitoring | `SENTRY_DSN` |
| Optional | `TWILIO_*` (phone OTP) |

⚠️ **Never commit real secrets.** In production these are set as host (e.g. Railway) environment variables, not files.

---

## Security

- **Secrets are gitignored and verified out of history:** `.env`, `firebase-service-account.json`, and all logs are excluded; the tracked tree contains no private keys, service-account JSON, or server secrets.
- **Transport & headers:** TLS everywhere, `helmet` CSP/HSTS, DB SSL with `rejectUnauthorized: true`.
- **Auth:** bcrypt password hashing, 1h JWT access tokens with rotating refresh tokens, mobile tokens in SecureStore, admin **TOTP 2FA**.
- **Abuse protection:** global + per-route rate limiting (Upstash), input validation, CORS allow-list.
- **Client-side Firebase config** (`mobile/android/app/google-services.json`) is committed by design — it is a public client identifier embedded in every shipped APK, restricted by package name + signing SHA, not a private secret. The Android **debug keystore** is the standard shared debug signer (never used for release builds).

For the launch security checklist (AI image moderation, production env locking, secret provisioning), see the roadmap below.

---

## Roadmap / pending work

> The app code is feature-complete and tested. Remaining items are production hardening and launch infrastructure that require live credentials/accounts. Detailed steps live in [`TO-DO-LIST.md`](TO-DO-LIST.md).

### 🔐 Security (before public launch)
- [ ] **AI image/video moderation** — run a vision-moderation pass before any generated image becomes public (currently only the text prompt is moderated).
- [ ] **Lock production env** — guarantee `NODE_ENV=production`; never ship the `COINS_DEV_PURCHASES` dev flag (it grants free coins).
- [ ] **Provision prod secrets** in the host env only (`FIREBASE_SERVICE_ACCOUNT_B64`, `SENTRY_DSN`, and all keys above).
- [x] Firebase service-account key rotated
- [x] Admin/super-admin TOTP 2FA

### 💳 Payments
- [ ] **Razorpay webhook** (`payment.captured`) as a browser-independent reliability net (verifier already written; needs a public URL + `RAZORPAY_WEBHOOK_SECRET`).
- [ ] **Switch to Razorpay Live keys** after business KYC.
- [ ] Make the **free-image daily quota atomic** (minor race under concurrent requests).

### 🚀 Launch infrastructure
- [ ] Buy a domain and **verify it in Resend** (SPF/DKIM/DMARC) so real users receive email.
- [ ] Set all **Railway** production env vars; verify `/health`.
- [ ] Run **production DB migrations** (idempotent scripts in `backend/database/`).
- [ ] **Firebase FCM** setup for background push delivery.
- [ ] **EAS build** the Android App Bundle; keep the upload keystore safe.
- [ ] **Play Console** Data Safety form + privacy policy URL.
- [ ] **Closed test** (~12 testers, ~14-day run for new personal dev accounts).

### 💡 Nice-to-have later
- [ ] Phone OTP delivery via Twilio (or hide phone-OTP UI).
- [ ] Custom backend domain instead of `*.up.railway.app`.

---

<sub>Built with Expo, Node, PostgreSQL/pgvector, and a Groq → Llama → Stability AI dream pipeline.</sub>
