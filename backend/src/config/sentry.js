// Backend error monitoring. No-op unless SENTRY_DSN is set, so it's safe to ship
// and activates the moment you add the DSN to .env (no code change, no redeploy logic).
const Sentry = require('@sentry/node');

const sentryEnabled = !!process.env.SENTRY_DSN;
if (sentryEnabled) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV || 'development',
    tracesSampleRate: 0.1,      // 10% performance traces
    sendDefaultPii: false,      // don't ship user PII
  });
}

module.exports = { Sentry, sentryEnabled };
