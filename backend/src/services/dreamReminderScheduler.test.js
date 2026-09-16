// node --test "src/**/*.test.js"
//
// nextSlotAfter is the arithmetic the whole feature rests on. If it is wrong
// the failure is silent — the timer arms for a moment that never arrives, and
// nobody is ever reminded. Nothing errors, nothing logs, the feature is simply
// dead. So it gets tested directly.
const test = require('node:test');
const assert = require('node:assert');
const { nextSlotAfter, LINES } = require('./dreamReminderScheduler');

// istNow() works in a shifted local domain, so plain local Dates are the right
// shape for these — the function only ever reads getHours/getMinutes.
const at = (h, m) => { const d = new Date(2026, 8, 16, h, m, 0, 0); return d; };
const S = (h, m) => ({ h, m });

test('no slots at all means nothing to arm', () => {
  assert.strictEqual(nextSlotAfter(at(9, 0), []), null);
});

test('picks the next slot later today', () => {
  const r = nextSlotAfter(at(6, 15), [S(8, 0), S(21, 30)]);
  assert.strictEqual(r.h, 8);
  assert.strictEqual(r.m, 0);
  assert.strictEqual(r.at.getDate(), 16);
});

test('skips slots that have already passed', () => {
  const r = nextSlotAfter(at(9, 0), [S(7, 0), S(8, 30), S(21, 30)]);
  assert.strictEqual(r.h, 21);
  assert.strictEqual(r.m, 30);
});

test('after the last slot it rolls to the first slot TOMORROW', () => {
  // The bug that would silently kill the feature: returning a time earlier
  // today, which is already past, so the timer fires instantly forever.
  const r = nextSlotAfter(at(23, 0), [S(7, 0), S(8, 30)]);
  assert.strictEqual(r.h, 7);
  assert.strictEqual(r.at.getDate(), 17, 'must be tomorrow');
  assert.ok(r.at.getTime() > at(23, 0).getTime(), 'must be in the future');
});

test('a slot exactly now counts as passed, not as due', () => {
  // Whoever is in the 08:00 slot has just been sent to by the firing tick; if
  // this returned 08:00 again the scheduler would re-fire in a tight loop.
  const r = nextSlotAfter(at(8, 0), [S(8, 0), S(9, 30)]);
  assert.strictEqual(r.h, 9);
  assert.strictEqual(r.m, 30);
});

test('unsorted slots are handled', () => {
  const r = nextSlotAfter(at(5, 0), [S(21, 30), S(6, 0), S(13, 0)]);
  assert.strictEqual(r.h, 6);
});

test('a single slot repeats day after day', () => {
  const before = nextSlotAfter(at(5, 0), [S(8, 0)]);
  assert.strictEqual(before.at.getDate(), 16);
  const after = nextSlotAfter(at(10, 0), [S(8, 0)]);
  assert.strictEqual(after.at.getDate(), 17);
});

test('the returned time is always strictly in the future', () => {
  // Every hour of the day, against a spread of slots: an armed delay of <= 0
  // is a busy loop, which on a scheduler means a hot process and a flood.
  const slots = [S(0, 0), S(7, 30), S(12, 0), S(23, 30)];
  for (let h = 0; h < 24; h += 1) {
    for (const m of [0, 15, 30, 45]) {
      const now = at(h, m);
      const r = nextSlotAfter(now, slots);
      assert.ok(r.at.getTime() > now.getTime(), `slot at ${h}:${m} was not in the future`);
    }
  }
});

test('midnight is a usable slot', () => {
  const r = nextSlotAfter(at(23, 45), [S(0, 0)]);
  assert.strictEqual(r.h, 0);
  assert.strictEqual(r.at.getDate(), 17);
});

test('every copy line asks for the dream and fits a notification', () => {
  assert.ok(LINES.length >= 3, 'needs variety or it becomes wallpaper');
  for (const l of LINES) {
    assert.ok(l.title.length > 0 && l.title.length <= 40, `title too long: ${l.title}`);
    assert.ok(l.body.length > 0 && l.body.length <= 90, `body too long: ${l.body}`);
  }
});
