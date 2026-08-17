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

// A phone that loses signal mid-request is not a bug, and there are a lot of
// phones. Left unfiltered these drown the issues that ARE bugs and burn the
// event quota, so a dead connection is dropped before it is sent.
//
// The signature is an axios error with no response at all: `Network Error`
// (never reached a server), ECONNABORTED (our own 60s timeout elapsed), or
// ERR_NETWORK. A real server fault still arrives with a status code and is
// reported normally — those we want to see.
const isConnectivityNoise = (event, hint) => {
  const err = hint?.originalException;
  if (!err) return false;
  if (err.response) return false;             // the server answered → a real error
  const code = err.code || '';
  if (code === 'ERR_NETWORK' || code === 'ECONNABORTED' || code === 'ETIMEDOUT') return true;
  return typeof err.message === 'string' && /network error|timeout of \d+ms exceeded/i.test(err.message);
};

export function initSentry() {
  if (!SENTRY_DSN) return null;
  try {
    const Sentry = require('@sentry/react-native');
    Sentry.init({
      dsn: SENTRY_DSN,
      tracesSampleRate: 0.1,
      enableAutoSessionTracking: true,
      beforeSend: (event, hint) => (isConnectivityNoise(event, hint) ? null : event),
    });
    _sentry = Sentry;
    return Sentry;
  } catch (_) { return null; }
}

export function captureError(error, context) {
  if (!_sentry) return;
  try { _sentry.captureException(error, context ? { extra: context } : undefined); } catch (_) {}
}
