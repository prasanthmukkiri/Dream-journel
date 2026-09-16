// node --test "src/**/*.test.js"
//
// These pin a coupling that is invisible from either file alone: server.js
// allows http://localhost:5173 in the PRODUCTION CORS allowlist, with
// credentials: true. That is only safe while the refresh cookie is
// sameSite: 'strict'. If someone relaxes it for a cross-site login flow, this
// test fails and points at the allowlist rather than letting a quiet
// account-takeover path open up.
const test = require('node:test');
const assert = require('node:assert');
const { refreshCookieOpts, REFRESH_MAX_AGE_MS } = require('./cookieOpts');

test("refresh cookie stays sameSite 'strict' — production CORS allows localhost:5173", () => {
  assert.strictEqual(refreshCookieOpts('production').sameSite, 'strict');
  assert.strictEqual(refreshCookieOpts('development').sameSite, 'strict');
});

test('refresh cookie is httpOnly in every environment', () => {
  // JS must never be able to read it, or XSS on the web app becomes a 30-day
  // takeover rather than a session-length one.
  assert.strictEqual(refreshCookieOpts('production').httpOnly, true);
  assert.strictEqual(refreshCookieOpts('development').httpOnly, true);
});

test('secure is on in production and off elsewhere', () => {
  // Off in dev on purpose: http://localhost would silently drop a secure cookie
  // and sign-in would appear to work until the first refresh.
  assert.strictEqual(refreshCookieOpts('production').secure, true);
  assert.strictEqual(refreshCookieOpts('development').secure, false);
});

test('refresh lifetime matches the 30-day refresh token', () => {
  // The cookie outliving the token strands the user on a dead cookie; the token
  // outliving the cookie logs them out early. Both are 30 days by contract.
  assert.strictEqual(REFRESH_MAX_AGE_MS, 30 * 24 * 60 * 60 * 1000);
  assert.strictEqual(refreshCookieOpts('production').maxAge, REFRESH_MAX_AGE_MS);
});
