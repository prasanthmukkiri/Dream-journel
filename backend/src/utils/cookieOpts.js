// Cookie options for the refresh token, in one place so they can be pinned by a
// test.
//
// sameSite: 'strict' is load-bearing beyond auth.js. server.js keeps
// http://localhost:5173 in the PRODUCTION CORS allowlist on purpose, so the web
// app can be run locally against Railway with no local backend (see the note
// there). That is only safe because of this setting: with 'strict' the browser
// never attaches this cookie to a cross-site request, so a page served from
// localhost:5173 cannot spend the victim's refresh token even though CORS
// answers it and credentials: true is set.
//
// Relaxing this to 'lax' or 'none' turns that allowlist entry into a real
// account-takeover path. If you ever need to, drop the localhost origins from
// the production allowlist in the same change.
const REFRESH_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const refreshCookieOpts = (env = process.env.NODE_ENV) => ({
  httpOnly: true,
  secure: env === 'production',
  sameSite: 'strict',
  maxAge: REFRESH_MAX_AGE_MS,
});

module.exports = { refreshCookieOpts, REFRESH_MAX_AGE_MS };
