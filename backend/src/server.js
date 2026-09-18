require('dotenv').config();

// Fail fast on missing signing secrets. Without this, a misconfigured deploy
// boots "healthy" and then 500s on every login/refresh (jwt.sign throws at
// request time). Refusing to start turns a silent auth outage into a loud,
// obvious deploy failure.
for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
  if (!process.env[key]) {
    // eslint-disable-next-line no-console
    console.error(`FATAL: ${key} is not set. Refusing to start — auth cannot work without it.`);
    process.exit(1);
  }
}

// Deploy-config guard. Nearly every security control (strict rate limits, hidden
// dev OTPs, disabled test purchases) keys off NODE_ENV === 'production'. If this
// runs on a hosting platform but NODE_ENV was never set to 'production', those
// protections silently switch OFF. Detect that misconfiguration and scream about
// it at boot so it can't slip into a real launch unnoticed.
if (process.env.NODE_ENV !== 'production') {
  const onPlatform = !!(process.env.RAILWAY_ENVIRONMENT || process.env.RENDER
    || process.env.FLY_APP_NAME || process.env.DYNO || process.env.KUBERNETES_SERVICE_HOST);
  const banner = onPlatform
    ? '  !!! CRITICAL: running on a hosting platform with NODE_ENV != "production" !!!\n' +
      '  Dev-mode security relaxations are ACTIVE: OTPs exposed in API responses,\n' +
      '  relaxed rate limits, test coin purchases possible. SET NODE_ENV=production NOW.'
    : '  NODE_ENV is not "production" — dev relaxations active (fine for local dev).';
  // eslint-disable-next-line no-console
  console.warn(`\n${'='.repeat(72)}\n${banner}\n${'='.repeat(72)}\n`);
}

const { Sentry, sentryEnabled } = require('./config/sentry'); // init early (after env)
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const logger = require('./config/logger');
const { globalLimiter } = require('./middleware/rateLimiter');
const errorHandler = require('./middleware/errorHandler');

const authRoutes = require('./routes/auth');
const dreamRoutes = require('./routes/dreams');
const userRoutes = require('./routes/users');
const legalRoutes = require('./routes/legal');
const messageRoutes = require('./routes/messages');
const notificationRoutes = require('./routes/notifications');
const connectionRoutes = require('./routes/connections');
const adminRoutes = require('./routes/admin');
const appRoutes = require('./routes/app');
const postRoutes = require('./routes/posts');
const coinRoutes = require('./routes/coins');
const { maintenanceGate } = require('./middleware/maintenance');

const app = express();

app.set('trust proxy', 1);

// Security Layer 1: Helmet
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'https://res.cloudinary.com'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        mediaSrc: ["'self'", 'https://res.cloudinary.com'],
        frameSrc: ["'none'"],
      },
    },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
    referrerPolicy: { policy: 'no-referrer' },
    permittedCrossDomainPolicies: false,
    noSniff: true,
    xssFilter: true,
    frameguard: { action: 'deny' },
  })
);

// Security Layer 2: CORS
const allowedOrigins = [
  process.env.FRONTEND_URL,
  'https://hallune.pravshi.com',        // production web app (custom domain)
  'https://dream-journel.vercel.app',   // Vercel deploy URL (before the custom domain is primary)
  // Allow a local Vite dev server (:5173) to run against this backend even in
  // production — lets admin work happen from a laptop with no local backend.
  // Safe to remove later; admin auth is Bearer-token based, not cookie-based.
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  ...(process.env.NODE_ENV === 'development'
    ? ['http://localhost:8081', 'exp://localhost:8081', 'http://localhost:8082', 'exp://localhost:8082',
       'http://localhost:5173', 'http://127.0.0.1:5173', 'http://172.20.10.2:5173'] // Hallune web (Vite)
    : []),
].filter(Boolean);

// In development, also allow any localhost / private-LAN origin (any port) so the
// web app works from the PC *and* from a phone's browser on the same Wi-Fi.
const isDev = process.env.NODE_ENV === 'development';
const devOriginAllowed = (origin) => {
  try {
    const { hostname } = new URL(origin);
    return hostname === 'localhost' || hostname === '127.0.0.1'
      || /^10\./.test(hostname) || /^192\.168\./.test(hostname)
      || /^172\.(1[6-9]|2\d|3[01])\./.test(hostname);
  } catch { return false; }
};

const corsOrigin = (origin, callback) => {
  if (!origin || allowedOrigins.includes(origin) || (isDev && devOriginAllowed(origin))) {
    callback(null, true);
  } else {
    callback(new Error('Not allowed by CORS'));
  }
};

app.use(
  cors({
    origin: corsOrigin,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  })
);

// Security Layer 3: Global Rate Limiter
app.use(globalLimiter);

// Razorpay webhook — its HMAC signature is computed over the RAW request body, so
// it must see the raw bytes (mounted BEFORE express.json, which would consume them).
// No auth (the signature IS the auth) and no maintenance gate (Razorpay must always
// reach it). Give it the raw Buffer; the handler verifies + parses.
app.use('/api/webhooks/razorpay', express.raw({ type: '*/*', limit: '1mb' }), require('./routes/razorpayWebhook'));

// Body parsing (10MB limit for audio uploads)
app.use(express.json({ limit: '12mb' }));
app.use(express.urlencoded({ extended: true, limit: '12mb' }));
app.use(cookieParser());

// Liveness probe — deliberately does NOT touch Postgres. This is what Railway,
// Cloudflare and uptime monitors poll, and a probe that queried the DB every
// interval was enough on its own to stop Neon's compute from ever autosuspending.
// It answers the question those systems actually act on: is this process up and
// serving? A dead DB is an alerting concern, not a reason to restart the app —
// see /health/db below for that.
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), uptime: Math.round(process.uptime()) });
});

// Readiness / deep check — verifies Postgres is actually reachable and returns
// 503 if not. Wakes Neon by design, so call it on demand or from a low-frequency
// alerting check; do NOT point a short-interval healthcheck at it.
app.get('/health/db', async (req, res) => {
  const out = { status: 'ok', timestamp: new Date().toISOString(), db: 'ok' };
  try {
    const pool = require('./config/database');
    await Promise.race([
      pool.query('SELECT 1'),
      new Promise((_, rej) => setTimeout(() => rej(new Error('db timeout')), 5000)),
    ]);
  } catch (e) {
    out.status = 'degraded'; out.db = 'down';
    return res.status(503).json(out);
  }
  res.json(out);
});

// Lightweight, UNGATED maintenance probe. The apps hit this to show a proper
// "under maintenance" screen (and to auto-recover when it lifts) instead of just
// getting a bare 503 on every content call. Deliberately NOT behind
// maintenanceGate — otherwise it'd be blocked exactly when it's needed.
app.get('/api/status', async (req, res) => {
  try {
    const { getSettings } = require('./services/appSettings');
    const s = await getSettings();
    res.json({
      maintenance: !!(s.maintenance_mode || s.app_enabled === false),
      message: s.maintenance_message || 'Hallune is undergoing maintenance. Please check back soon.',
    });
  } catch (_) {
    res.json({ maintenance: false }); // fail-open: never trap users in a maintenance screen
  }
});

// Admin + auth are never gated by maintenance mode (staff must be able to log
// in and toggle it back; users must be able to authenticate).
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/legal', legalRoutes);

// User-facing content routes — blocked while in maintenance / app-off.
app.use('/api/dreams', maintenanceGate, dreamRoutes);
app.use('/api/posts', maintenanceGate, postRoutes);
app.use('/api/users', maintenanceGate, userRoutes);
app.use('/api/messages', maintenanceGate, messageRoutes);
app.use('/api/notifications', maintenanceGate, notificationRoutes);
app.use('/api/connections', maintenanceGate, connectionRoutes);
app.use('/api/app', maintenanceGate, appRoutes);
app.use('/api/coins', maintenanceGate, coinRoutes);
app.use('/api/top', maintenanceGate, require('./routes/top'));
app.use('/api/push', require('./routes/push')); // web-push subscription mgmt (no maintenance gate)

// 404
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler (must be last)
if (sentryEnabled) Sentry.setupExpressErrorHandler(app); // captures route errors, then falls through
app.use(errorHandler);

const PORT = process.env.PORT || 5000;
const http = require('http');
const { initSocket } = require('./socket');
const server = http.createServer(app);
initSocket(server); // real-time layer (chat, typing, presence)
server.listen(PORT, '0.0.0.0', () => {
  logger.info(`Hallune server running on port ${PORT}`, { env: process.env.NODE_ENV });

  // Schedulers send real notifications to real people, and Neon is SHARED
  // between local and production (see CLAUDE.md). Without this gate, running
  // `npm run dev` on a laptop boots the campaign scheduler against the live
  // database — and because the job lock is first-to-claim, the laptop can win
  // the claim and push-notify the entire user base from someone's desk.
  //
  // So they run in production only. Set RUN_SCHEDULERS=1 to opt in deliberately
  // when that is genuinely what you want.
  const runSchedulers = process.env.NODE_ENV === 'production' || process.env.RUN_SCHEDULERS === '1';

  if (!runSchedulers) {
    logger.info('Schedulers not started (non-production) — set RUN_SCHEDULERS=1 to override');
  } else {
    // Daily push-campaign scheduler (super-admin controlled, IST).
    try { require('./services/pushScheduler').startScheduler(); } catch (e) { logger.warn('scheduler start failed', { error: e.message }); }

    // Per-user morning dream reminder (IST, event-driven — see the service).
    try { require('./services/dreamReminderScheduler').startScheduler(); } catch (e) { logger.warn('dream reminder scheduler start failed', { error: e.message }); }

    // Weekly Dream Report notification (Sunday 19:00 IST — see the service).
    try { require('./services/weeklyReportScheduler').startScheduler(); } catch (e) { logger.warn('weekly report scheduler start failed', { error: e.message }); }

    // Bi-monthly Top-Dreams snapshot scheduler (seeds current period on boot).
    try { require('./services/topDreamsScheduler').startScheduler(); } catch (e) { logger.warn('top-dreams scheduler start failed', { error: e.message }); }
  }

  // One warm-up so the first real request doesn't also pay for opening the pool.
  // There is deliberately NO recurring ping: the old 4-minute keep-alive sat
  // inside Neon's 5-minute autosuspend window, so the compute never once went
  // to sleep and billed CU-hours around the clock. A cold start after genuine
  // idle (roughly 0.5–3s on the first query) is expected and accepted.
  require('./config/database').query('SELECT 1').catch(() => {});
});

// ── Graceful shutdown ────────────────────────────────────────────────────────
// Railway (and most PaaS) send SIGTERM on every deploy/restart. Without this,
// in-flight requests are cut off mid-write and DB connections aren't released.
// We stop accepting new connections, let current requests finish, then drain the
// pool — with a hard timeout so a stuck request can't block the deploy forever.
let shuttingDown = false;
const shutdown = (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`Received ${signal} — shutting down gracefully`);
  const hardExit = setTimeout(() => { logger.warn('Forced exit (drain timed out)'); process.exit(1); }, 10000);
  hardExit.unref();
  server.close(async () => {
    try { const pool = require('./config/database'); await pool.end(); } catch (_) {}
    logger.info('Shutdown complete');
    clearTimeout(hardExit);
    process.exit(0);
  });
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// A stray rejection or thrown error off the request path would otherwise crash
// or silently wedge the process (Sentry only wraps route handlers). Report it,
// and on a truly uncaught exception exit so Railway restarts a clean process.
process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { reason: reason?.message || String(reason) });
  if (sentryEnabled) { try { Sentry.captureException(reason); } catch (_) {} }
});
process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', { error: err?.message, stack: err?.stack });
  if (sentryEnabled) { try { Sentry.captureException(err); } catch (_) {} }
  shutdown('uncaughtException');
});

module.exports = app;
