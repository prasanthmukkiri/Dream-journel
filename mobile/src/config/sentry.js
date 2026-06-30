// Mobile crash reporting (Sentry).
//
// To ACTIVATE:
//   1) paste your DSN below,
//   2) native rebuild:  npx expo prebuild --clean  &&  npx expo run:android
//      (Sentry's native module needs the rebuild; it can't run in Expo Go / the
//       current dev client until then.)
//
// While SENTRY_DSN is empty this is a complete no-op — the @sentry/react-native
// module is never even required, so it cannot affect the JS bundle or the emulator.
export const SENTRY_DSN = 'https://28d3238c622317a7803ceb8b1697c048@o4511616779812864.ingest.us.sentry.io/4511616816316416';

let _sentry = null;

export function initSentry() {
  if (!SENTRY_DSN) return null;
  try {
    const Sentry = require('@sentry/react-native');
    Sentry.init({ dsn: SENTRY_DSN, tracesSampleRate: 0.1, enableAutoSessionTracking: true });
    _sentry = Sentry;
    return Sentry;
  } catch (_) { return null; }
}

export function captureError(error, context) {
  if (!_sentry) return;
  try { _sentry.captureException(error, context ? { extra: context } : undefined); } catch (_) {}
}
