# CLAUDE.md — Hallune

Guidance for Claude Code (and any AI agent) working in this repo. **These rules override default behavior — follow them exactly.** Keep changes small, faithful to the surrounding code, and shipped to **both web and Android** (see Feature Parity).

---

## 1. Project Overview

**Hallune** is a dream‑social network / AI dream journal — record a dream, get an AI‑generated visual + analysis, share it, match with similar dreamers, and see dreams on a live world map. It is a product of the **pravshi** company.

- **Platforms:** Android (primary, launching **Aug 15 2026**), Web (live now), iOS (later). Strict **web ↔ Android feature parity**.
- **Android package (frozen — never rename):** `app.echodream` (baked into FCM / google‑services / Play listing).
- **Domains:** app `hallune.pravshi.com` (Vercel) · API `api.pravshi.com` (Railway, behind Cloudflare) · OTP sender `noreply@pravshi.com` (Resend) · support inbox `support@pravshi.com` (Zoho).

### Monorepo layout
```
backend/   Node + Express REST API + Socket.IO   (source of truth)
web/       Vite + React + react-router           (hallune.pravshi.com)
mobile/    Expo (SDK 52) + React Native 0.76      (app.echodream)
```
`backend/` and both clients share one API contract. The web and mobile API clients (`web/src/lib/api.js`, `mobile/src/services/api.js`) mirror each other — add endpoints to both.

---

## 2. Architecture

### Backend (`backend/`)
- **Express** REST, **Socket.IO** realtime, JWT auth. Entry: `src/server.js`.
- **DB:** Neon **Postgres** (`pg` pool, `src/config/database.js`). ⚠️ Neon is **shared between local and prod** — a local migration hits production data.
- **Cache / OTP / rate‑limit state:** Upstash **Redis** (REST client, `src/config/redis.js`). In `NODE_ENV=development` an in‑memory `devRedis` is used instead.
- **Realtime:** `src/socket.js` — auth accepts a user OR admin JWT; rooms `user:<id>`, `admin:<id>`, `staff`. Helpers: `emitToUser`, `emitToAdmin`, `emitToStaff`. REST stays the source of truth; sockets only push.
- **AI:** Groq `llama-3.3-70b-versatile` (dream analysis, support triage, prompt building), Stability `sd3.5-large` (dream images), Gemini (embeddings), Cloudinary (media/video hosting + transforms).
- **Payments:** Razorpay (web coin purchases, server‑verified signature) + Google Play Billing via `react-native-iap` (Android). Coins are **server‑authoritative**.
- **Email:** Resend (transactional/OTP) via `src/services/emailService.js` (`sendMail`, `sendOTPEmail`).
- **Push:** Firebase **FCM** (mobile) + **VAPID web‑push** (browser) — both fan out from `pushService`.
- **Migrations:** `backend/database/*.js` — plain scripts, **run manually** (`node database/<name>.js`), **additive + idempotent**, backfills guarded so re‑runs are safe.

### Web (`web/`)
- Vite + React 18 + react-router. Consumer app under `Protected`; admin console under `/admin/*` (`AdminShell`, separate admin token/socket).
- API: `web/src/lib/api.js` (`VITE_API_URL` → `api.pravshi.com`). Stale‑while‑revalidate cache: `web/src/utils/dataCache.js`.

### Mobile (`mobile/`) — the React Native app
- **Expo SDK 52**, **React Native 0.76.7**, React 18.3.1. Runs as a **dev‑client** build in development.
- **Navigation:** React Navigation 6 — `@react-navigation/native` + `stack` + `bottom-tabs`. `react-native-screens` + `react-native-safe-area-context` enabled.
- **State/data:** local component state + `hooks/useCachedData.js` (stale‑while‑revalidate, persisted via AsyncStorage). No Redux/MobX — keep it that way unless there's a strong reason.
- **Key libs:** `axios`, `socket.io-client`, `expo-image` (images), `expo-av` (dream audio), `expo-notifications` (FCM), `react-native-maps` + `react-native-webview` (dream map = Mapbox in a WebView), `react-native-reanimated` 3.16, `react-native-gesture-handler`, `expo-linear-gradient`, `@sentry/react-native`.
- **Auth storage:** access token in `expo-secure-store` / AsyncStorage; refresh handled by an axios interceptor. Config lives in `app.json` (`expo.extra`).

### Cross‑cutting domain concepts
- **Auth:** email+password, Google OAuth, email‑OTP verification (phone OTP hidden for launch). JWT **access (1h)** + **refresh (30d, httpOnly cookie)**. Admin tokens 8h with **TOTP or email‑OTP 2FA**.
- **Profile‑completion gate:** social/phone signups have no dob/sex/country; they're forced through Complete Profile before app access.
- **Coins:** buy AI generations; balances only ever change server‑side via verified purchases or admin adjustments.
- **Support:** session‑based (`support_sessions`) — request → waiting → agent accepts → chat → either side ends → archived history.
- **Admin roles:** `superadmin`, `admin`, `manager`, `support` — enforced by `requireRole`.

---

## 3. Feature Parity (hard rule)

**Anything user‑facing must land on BOTH web and Android** (and the backend endpoint they share). When you add/change a feature:
1. Backend endpoint (once).
2. `web/src/lib/api.js` **and** `mobile/src/services/api.js` helpers.
3. Web UI **and** mobile UI.
Never ship one side only. If a piece is deferred, say so explicitly in the summary.

---

## 4. UI/UX Standards

- **Theme:** dark, dreamy. Web tokens in `web/src/styles.css` (`:root` CSS vars); mobile in `mobile/src/utils/theme.js` (`colors`, `fontSize`, `spacing`, `borderRadius`). **Always use the tokens — never hard‑code hex** unless matching an existing one‑off.
- **Brand:** purple→magenta→pink gradients (`#7c3aed → #d946ef → #ec4899`), cyan accent (`#22d3ee`), gold coins (`#fbbf24`). Product name is **Hallune** (never "ECHO"/"echo" — legacy).
- **Layout:** match existing screens' spacing/rhythm. Respect safe areas (`react-native-safe-area-context`), status bar, and the bottom nav (~66px reserve).
- **States:** every data view needs **loading (skeleton, not just spinner), empty, and error‑with‑retry** states. Hydrate from cache first so returning to a screen is instant — no skeleton flash on re‑nav.
- **Copy:** write from the user's side — plain, warm, specific. Buttons say exactly what happens; errors say what went wrong + how to fix. No jargon, no "ECHO".
- **Feedback:** use the `haptics` util (`mobile/src/utils/haptics.js`) for taps/success/error; toasts for confirmations; optimistic updates for likes/deletes/votes (roll back on failure).
- **Accessibility:** legible contrast on the dark ground, `hitSlop` on small touch targets, `numberOfLines` + ellipsis on constrained text, keyboard‑avoiding on inputs.

---

## 5. Animation Standards

Animations should feel intentional and run at 60fps on the **UI thread** — never block JS.

- **Engine:** **Reanimated 3** is the standard for anything beyond a trivial fade (it's installed). Prefer it over the legacy `Animated` API. Use `expo-linear-gradient` for gradients, `ActivityIndicator` for indeterminate spinners.
- **Gestures:** drive with `react-native-gesture-handler` + Reanimated worklets (never `PanResponder` + JS `Animated`).
- **Rules of thumb:** short (150–300ms) for UI transitions, spring for playful/physical motion, ease for functional. Don't animate layout‑thrashing properties on the JS thread. Debounce/limit ambient effects (e.g. the `Stars` background) so they don't tax low‑end devices.
- **Respect reduced motion:** gate non‑essential motion behind the OS "reduce motion" setting where feasible.
- **Web:** CSS transitions/keyframes in `styles.css`; keep durations consistent with mobile.

---

## 6. Moti + Reanimated Standards

### Reanimated 3 (installed — `react-native-reanimated ~3.16`)
- The **babel plugin must stay last** in `babel.config.js` (`'react-native-reanimated/plugin'`). Never remove it.
- **Worklets:** animation logic runs on the UI thread. Keep worklet bodies pure; only call back to JS with `runOnJS`, and never inside a hot per‑frame path.
- Use `useSharedValue` for animated state, `useAnimatedStyle` for styles, `withTiming`/`withSpring`/`withDelay` for transitions, `useAnimatedScrollHandler` for scroll‑driven UI.
- Prefer built‑in **Layout Animations** (`Layout`, `FadeIn`, `SlideInUp`, `AnimatePresence`‑style entering/exiting) for list item enter/exit instead of hand‑rolled timing.
- Don't read `.value` during render; don't allocate objects inside worklets each frame; memoize animated styles.

### Moti (recommended, **not yet a dependency** — adopt for declarative animations)
Moti wraps Reanimated with a declarative API and is the recommended default for simple, readable component animations. To adopt:
```
cd mobile && npx expo install moti react-native-reanimated
```
Standards once added:
- Use `<MotiView>` / `<MotiText>` with `from` / `animate` / `transition` for enter/state animations — reach for raw Reanimated only when you need gesture‑driven or per‑frame control.
- Use `AnimatePresence` for mount/unmount (modals, toasts, chat bubbles), `useDynamicAnimation()` for imperative sequences, and Moti `transition={{ type: 'timing'|'spring' }}` consistent with §5 durations.
- Don't mix a Moti `animate` prop and a Reanimated `useAnimatedStyle` on the same node — pick one owner per component.

Until Moti is installed, implement animations directly with Reanimated 3 following the rules above.

---

## 7. React Native Best Practices

- **Lists:** use `FlatList`/`SectionList` (never `.map` in a `ScrollView` for long data). Provide a stable `keyExtractor`; memoize `renderItem` components (`React.memo`, `useCallback`); use `getItemLayout` when rows are fixed‑height. Give bubbles/cards a bounded `maxWidth` so text wraps (a common layout bug).
- **Re‑renders:** `useCallback`/`useMemo` for props passed to memoized children; avoid creating new objects/functions inline in hot render paths.
- **Images:** always `expo-image` (`Image` from `expo-image`) with `contentFit` + caching; never the RN core `Image` for remote content. Use thumbnails (`thumb_url`) in lists, full image on detail.
- **Threads:** keep heavy work off the JS thread; defer post‑interaction work with `InteractionManager`. No synchronous JSON of huge payloads in render.
- **Platform:** use `Platform.select`/`Platform.OS` for divergence; `KeyboardAvoidingView` (`padding` on iOS) around inputs; `StatusBar.currentHeight` for Android top inset.
- **Networking:** all API calls go through `services/api.js` (axios instance with interceptors) — don't hand‑roll `fetch` in screens. Handle 401 refresh centrally.
- **No `console.log` in committed code** (use it only while debugging). No unused imports. Match the existing file's comment density and idiom.

---

## 8. Expo Best Practices

- **Managed via EAS.** Production builds are **AAB** through `eas build`; bump `expo.android.versionCode` every release. Don't eject/prebuild‑customize without a real need.
- **Config in `app.json`** (`expo.extra`, plugins, permissions). Runtime env via **`EXPO_PUBLIC_*`** vars (inlined by Metro at start) — e.g. `EXPO_PUBLIC_API_URL=https://api.pravshi.com` runs the app against Railway without a local backend. Never put secrets in `EXPO_PUBLIC_*` (they ship in the bundle).
- **Secrets** (Sentry auth token, service accounts): EAS secrets, not the repo.
- **Use Expo modules** over community forks where one exists: `expo-image`, `expo-av`, `expo-notifications`, `expo-secure-store`, `expo-location`, `expo-linear-gradient`.
- **SDK upgrades** are deliberate, all‑at‑once, and tested on the `Pixel_Light` AVD (heavier AVDs freeze this dev machine). Run `npx expo install` (not raw `npm install`) so native versions stay SDK‑compatible.
- Dev reload: Fast Refresh on save; full reload = double‑`R` / `Ctrl+M` → Reload / `adb shell input keyevent 82`.

---

## 9. Performance Rules

- **Cache screen data** with `useCachedData` (mobile) / `dataCache` (web): hydrate instantly from the last snapshot, revalidate quietly in the background, and only refetch when stale. Never `setLoading(true); setData([])` on a re‑mount if a cache exists.
- **Paginate** feeds/lists (cursor‑based); never load unbounded rows. Cap queries with `LIMIT`.
- **Virtualize** long lists; memoize rows; avoid re‑rendering the whole list on one item's change.
- **Images:** thumbnails in lists, lazy‑load, `expo-image` cache. Compress before upload.
- **Minimize socket chatter** and over‑fetching; debounce search/typing.
- **DB:** index hot query columns; avoid N+1 (use `LATERAL`/joins as elsewhere in the codebase). Redis‑cache expensive reads (15 min) with graceful degradation.

---

## 10. Security Rules

- **Server is the source of truth.** Clients never set balances, prices, or privileged fields. Coin credits happen only via verified purchases (Razorpay signature / Play receipt) or admin endpoints — with replay protection (`purchase_receipts` UNIQUE).
- **Secrets in env, never in code or client bundles.** Never commit `.env`. Never log tokens, OTPs, secrets, or full request bodies.
- **Validate & sanitize all input** (`express-validator`); escape user content rendered as HTML (XSS); parameterized SQL only (no string‑built queries with user input).
- **Rate limit** auth and expensive endpoints (`middleware/rateLimiter.js`, keyed by `cf-connecting-ip`). Auth actions share one per‑IP bucket — keep it generous enough for real onboarding (carrier NAT) but bounded.
- **Auth:** JWT access short‑lived; refresh in an **httpOnly, secure, sameSite** cookie; admin actions require an admin token + role check (+ 2FA for sensitive roles). Email verification is **consumed only after** the account is created (a failed create must not burn it).
- **Privacy:** anonymous dreams must **stay anonymous everywhere** (never leak the author on their profile or in shaped payloads). Handle DOB/location as PII.
- **Prod hardening:** no stack traces to clients (`errorHandler` gates on `NODE_ENV`); strict CORS allowlist; HTTPS only; maintenance gate returns 503 cleanly.

---

## 11. Code Review Rules

When reviewing (or self‑reviewing before commit), check in this order:
1. **Correctness** — does it do what's intended, including edge cases (empty, error, offline, first‑run, race)?
2. **Security** — §10. Any client‑trusted value, missing validation, leaked secret, or auth gap?
3. **Parity** — §3. Is it on web **and** mobile (+ shared endpoint)?
4. **Performance** — §9. New unbounded query, N+1, missing cache, list without virtualization, avoidable re‑render?
5. **Migrations** — additive + idempotent + guarded backfill? Safe to re‑run? Deploy‑ordered (run before code that needs it)?
6. **Fit** — matches surrounding style, tokens (§4), and idioms; no dead code, no stray `console.log`, no unused imports.
7. **Blast radius** — small, focused diff; no unrelated refactors; reversible.
Flag issues most‑severe first; don't rubber‑stamp.

---

## 12. DevOps Rules

- **Deploy = push to `main`.** Railway auto‑deploys the backend; Vercel auto‑deploys the web. Mobile ships via a separate **EAS AAB build** — code merged to `main` is NOT on phones until a build is cut.
- **Git author must be** `prasanthmukkiri <prasanthnaidu0987@gmail.com>` or Vercel blocks the deploy (team membership). Commit style: `type(scope): summary` + `Co-Authored-By: Claude …`. Branch off `main`; **commit/push only when asked.**
- **Migrations** run manually against Neon (`node backend/database/<name>.js`) — and, because Neon is shared, **run before pushing** the code that depends on the new schema so there's no broken window. Verify the backfill afterward.
- **Env vars** live on **Railway** (backend) and **Vercel** (web) and in local `.env` (gitignored) — keep the three in sync for anything that must work in all environments. `VAPID_*`, `RAZORPAY_*` (live vs test), `SENTRY_*`, `NEON_*`, `UPSTASH_*`, `RESEND_API_KEY`, etc.
- **API is Cloudflare‑fronted** (`api.pravshi.com` → Cloudflare → Railway; SSL/TLS Full (strict)). Don't repoint clients off `api.pravshi.com` without updating web `lib/api.js`, admin `adminApi.js`, and mobile `app.json` + `services/api.js` together.
- **Line endings:** repo uses LF; Windows checkouts warn about CRLF — harmless.
- **Never** skip hooks, force‑push shared branches, or run destructive DB ops without an explicit ask and a snapshot.

---

## 13. Common Commands

```bash
# Backend (local dev → shared Neon, in-memory Redis, devOtp path)
cd backend && npm run dev                 # nodemon on :5000
node database/<migration>.js              # run a migration (manual)

# Web
cd web && npm run dev                      # Vite on :5173 (uses live api.pravshi.com)
npm run build

# Mobile (Expo dev client; emulator = Pixel_Light AVD)
cd mobile && npx expo start                                   # local backend (10.0.2.2:5000)
cd mobile && EXPO_PUBLIC_API_URL=https://api.pravshi.com npx expo start   # run against Railway
npx expo run:android                       # native debug build + install
```

---

## 14. Project Gotchas (read before you get bitten)

- **Neon is shared local↔prod** — treat every migration/query as production.
- **Package `app.echodream` is frozen** — renaming breaks FCM + Play listing.
- **Emulator:** use the **`Pixel_Light`** AVD; heavier 16KB‑page images freeze this machine.
- **JDK:** the machine has a very new JDK that RN's Gradle dislikes — prefer the Metro + existing debug‑build path over a full `run:android` rebuild when only JS changed.
- **Auth rate limit** is a single shared per‑IP bucket; watch it during onboarding tests.
- **Brand text is "Hallune"** — grep for and kill any "ECHO"/"echo" leftovers.
- **Phone/SMS OTP is intentionally hidden for launch** (no SMS provider yet).

---

## 15. Agent Routing & Handoffs

Seven project subagents live in `.claude/agents/`. **All seven run on Claude Opus**; they differ
only in reasoning `effort`. Claude Code routes to them automatically from each agent's
`description` — you should not need to name one by hand for normal work.

### The seven agents

| Agent | Effort | Responsibility |
|---|---|---|
| `hallune-architect` | max | Planning, system design, dependency + risk analysis, migration ordering, work breakdown. Analyzes and plans; does not implement. |
| `hallune-backend` | xhigh | Express routes, Postgres schema/queries, migrations, authz, Socket.IO, validation, rate limiting, caching, pagination, backend performance. |
| `hallune-frontend` | high | `web/` + `mobile/` UI — screens, pages, components, navigation, theming, animation, UI state, client performance. Enforces web↔Android parity. |
| `hallune-ai` | max | Prompts, LLM calls, structured output, embeddings, ranking/scoring **quality**, taste + dream matching, RAG support bot, AI moderation, AI cost. |
| `hallune-tester` | xhigh | Writes/runs tests, edge cases, failure scenarios, regression, fix verification. Test files only. |
| `hallune-debugger` | max | Reproduce → root cause → minimal fix → re-run the exact reproduction. |
| `hallune-security` | max | Auth, authz, secrets, PII, privacy, vulnerabilities. Read-only review gate. |

### Ownership — who owns what

- **`web/src/lib/api.js` and `mobile/src/services/api.js` belong solely to `hallune-backend`.**
  `hallune-frontend` may read them and call their helpers, but never creates or modifies helpers
  there — a missing or wrong helper is handed back to `hallune-backend`.
- **Feed / ranking is split.** `hallune-ai` owns scoring quality, embeddings, ranking logic, taste
  matching, dream matching and recommendation quality. `hallune-backend` owns the route,
  pagination, SQL, data retrieval, query performance and persistence around it.
- `hallune-tester` writes test files only and never edits application code to make a test pass.
- `hallune-security` has no `Edit`/`Write` tools and is invoked for auth, authz, sensitive data,
  DB access, API security, secrets/env handling, privacy-sensitive work, and pre-release review —
  not for routine UI or refactor changes.

### The tester → debugger → tester loop

```
hallune-tester detects and reproduces a failure
        ↓
hallune-debugger receives the failure + reproduction
        ↓  investigates → root cause → minimal fix
        ↓  re-runs the EXACT original reproduction itself and confirms it passes
        ↓
hallune-tester performs broader regression testing
        ↓
PASS → continue     FAIL → back to hallune-debugger
```

### Orchestration rules

- **Subagents cannot spawn or call one another.** The main Claude session is the orchestrator.
- When a subagent report ends with `## Handoff → <agent>`, the main session should dispatch that
  agent, passing the handoff report as context.
- **Agents must not assume another agent completed work** unless it is explicitly verified in the
  working tree — open the file and check, don't trust the handoff note.
- **Avoid concurrent edits to the same files.** Don't dispatch two agents that touch the same file
  in parallel; sequence them instead. Every build-capable agent re-reads a file immediately before
  editing and inspects `git diff` around significant edits.
</content>
