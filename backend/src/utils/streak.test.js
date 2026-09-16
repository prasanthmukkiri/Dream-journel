// node --test "src/**/*.test.js"
//
// The rule that matters is "journalling every day must never reset your
// streak". A streak that breaks unfairly is worse than no streak at all — it
// punishes exactly the behaviour the feature is meant to reward.
const test = require('node:test');
const assert = require('node:assert');
const { nextStreak } = require('./streak');

const D = (s) => new Date(s + 'T00:00:00Z');
const TODAY = D('2026-09-16');

test('a first ever dream starts the streak at one', () => {
  assert.strictEqual(nextStreak(null, TODAY, 0), 1);
  assert.strictEqual(nextStreak(undefined, TODAY, 0), 1);
});

test('recording yesterday then today continues the streak', () => {
  assert.strictEqual(nextStreak(D('2026-09-15'), TODAY, 1), 2);
  assert.strictEqual(nextStreak(D('2026-09-15'), TODAY, 9), 10);
});

test('a second dream on the same day does not double-count', () => {
  // Someone who records two dreams in one morning has journalled one day.
  assert.strictEqual(nextStreak(D('2026-09-16'), TODAY, 5), 5);
});

test('a gap resets to one, not to zero', () => {
  // They did just record a dream — day one of the next streak, never zero.
  assert.strictEqual(nextStreak(D('2026-09-13'), TODAY, 12), 1);
  assert.strictEqual(nextStreak(D('2025-01-01'), TODAY, 40), 1);
});

test('a time component on the date cannot shift the day', () => {
  // last_dream_date is a DATE, but callers may hand over a timestamp. 23:59
  // yesterday and 00:01 yesterday are both simply yesterday.
  assert.strictEqual(nextStreak(new Date('2026-09-15T23:59:59Z'), TODAY, 3), 4);
  assert.strictEqual(nextStreak(new Date('2026-09-15T00:00:01Z'), TODAY, 3), 4);
});

test('a date in the future never punishes the user', () => {
  // Clock skew, or a row edited by hand. Losing a 30-day streak to a server
  // clock is the worst possible outcome, so hold rather than reset.
  assert.strictEqual(nextStreak(D('2026-09-20'), TODAY, 30), 30);
});

test('a malformed date starts at one rather than throwing', () => {
  assert.strictEqual(nextStreak('not-a-date', TODAY, 7), 1);
});

test('a missing or nonsense current streak still yields at least one', () => {
  assert.strictEqual(nextStreak(D('2026-09-15'), TODAY, null), 1);
  assert.strictEqual(nextStreak(D('2026-09-16'), TODAY, 0), 1);
  assert.strictEqual(nextStreak(D('2026-09-16'), TODAY, -3), 1);
});

test('a month boundary is just another day', () => {
  assert.strictEqual(nextStreak(D('2026-08-31'), D('2026-09-01'), 4), 5);
});

test('a leap day is just another day', () => {
  assert.strictEqual(nextStreak(D('2028-02-28'), D('2028-02-29'), 2), 3);
  assert.strictEqual(nextStreak(D('2028-02-29'), D('2028-03-01'), 3), 4);
});
