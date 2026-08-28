// node --test "src/**/*.test.js"
//
// A ban that only holds on one of five sign-in paths is not a ban. These pin
// the decision itself; the routes are responsible for calling it everywhere a
// token is minted.
const test = require('node:test');
const assert = require('node:assert');
const { banMessage, banHasElapsed } = require('./banCheck');

const NOW = Date.parse('2026-08-29T12:00:00Z');
const future = new Date(NOW + 86400000).toISOString();
const past = new Date(NOW - 86400000).toISOString();

test('an active account is allowed through', () => {
  assert.strictEqual(banMessage({ account_status: 'active' }, NOW), null);
});

test('a permanent ban is refused, and says why when a reason exists', () => {
  const msg = banMessage({ account_status: 'perm_banned', ban_reason: 'harassment' }, NOW);
  assert.match(msg, /permanently suspended/i);
  assert.match(msg, /harassment/);
});

test('a permanent ban with no reason still refuses', () => {
  assert.match(banMessage({ account_status: 'perm_banned' }, NOW), /permanently suspended/i);
});

test('a temp ban still running is refused', () => {
  assert.match(banMessage({ account_status: 'temp_banned', banned_until: future }, NOW), /suspended until/i);
});

test('a temp ban that has elapsed lets the user back in', () => {
  assert.strictEqual(banMessage({ account_status: 'temp_banned', banned_until: past }, NOW), null);
  assert.strictEqual(banHasElapsed({ account_status: 'temp_banned', banned_until: past }, NOW), true);
});

test('an unelapsed temp ban is not cleared', () => {
  assert.strictEqual(banHasElapsed({ account_status: 'temp_banned', banned_until: future }, NOW), false);
});

// The dangerous direction is failing OPEN: a malformed row must not read as
// "not banned", or a bad write becomes a way back in.
test('a temp ban with no end date is refused rather than ignored', () => {
  assert.match(banMessage({ account_status: 'temp_banned', banned_until: null }, NOW), /suspended/i);
});

test('a temp ban with an unparseable end date is refused', () => {
  assert.match(banMessage({ account_status: 'temp_banned', banned_until: 'not-a-date' }, NOW), /suspended/i);
  assert.strictEqual(banHasElapsed({ account_status: 'temp_banned', banned_until: 'not-a-date' }, NOW), false);
});

test('a missing user is not treated as banned', () => {
  // Callers handle "no such account" themselves with a 404/401; this must not
  // turn that into a confusing 403.
  assert.strictEqual(banMessage(null, NOW), null);
  assert.strictEqual(banMessage(undefined, NOW), null);
});

test('an unknown account_status is allowed (only real bans block)', () => {
  assert.strictEqual(banMessage({ account_status: 'pending_review' }, NOW), null);
});
