// node --test "src/**/*.test.js"
//
// nextSlotAfter and weekKey are the two pieces that fail SILENTLY. A wrong slot
// arms a timer for a moment that never arrives; a wrong week key either sends
// twice in one week or never sends again. Neither throws, neither logs.
const test = require('node:test');
const assert = require('node:assert');
const { nextSlotAfter, weekKey } = require('./weeklyReportScheduler');

// 2026-09-18 is a Friday. Local Dates are the right shape — the function only
// reads getDay/getHours, matching istNow()'s shifted domain.
const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min, 0, 0);

test('mid-week arms the coming Sunday at 19:00', () => {
  const r = nextSlotAfter(at(2026, 9, 18, 2, 30)); // Friday 02:30
  assert.strictEqual(r.getDay(), 0, 'must be a Sunday');
  assert.strictEqual(r.getHours(), 19);
  assert.strictEqual(r.getDate(), 20, 'the 20th is the next Sunday');
});

test('Sunday BEFORE the slot arms today', () => {
  const r = nextSlotAfter(at(2026, 9, 20, 9, 0)); // Sunday morning
  assert.strictEqual(r.getDate(), 20);
  assert.strictEqual(r.getHours(), 19);
});

test('Sunday AFTER the slot arms next Sunday, not today', () => {
  // The bug that would fire in a tight loop: returning a time already past.
  const now = at(2026, 9, 20, 20, 0); // Sunday 20:00, slot gone
  const r = nextSlotAfter(now);
  assert.strictEqual(r.getDate(), 27, 'must roll a week forward');
  assert.ok(r.getTime() > now.getTime());
});

test('exactly at the slot counts as passed, so it cannot re-fire', () => {
  const now = at(2026, 9, 20, 19, 0);
  const r = nextSlotAfter(now);
  assert.ok(r.getTime() > now.getTime(), 'must be strictly in the future');
  assert.strictEqual(r.getDate(), 27);
});

test('the armed time is always in the future, from every hour of the week', () => {
  for (let d = 14; d <= 27; d += 1) {
    for (const h of [0, 6, 12, 18, 19, 20, 23]) {
      const now = at(2026, 9, d, h, 0);
      const r = nextSlotAfter(now);
      assert.ok(r.getTime() > now.getTime(), `slot for ${d}/${h}:00 was not in the future`);
      assert.strictEqual(r.getDay(), 0, `slot for ${d}/${h}:00 was not a Sunday`);
      assert.ok(r.getTime() - now.getTime() <= 8 * 86400000, 'never more than a week out');
    }
  }
});

test('a month boundary is just another week', () => {
  const r = nextSlotAfter(at(2026, 9, 30, 10, 0)); // Wed 30 Sep
  assert.strictEqual(r.getDay(), 0);
  assert.strictEqual(r.getMonth() + 1, 10, 'rolls into October');
});

test('the week key is stable across one week and changes across two', () => {
  // Same week (Mon..Sun) must share a key, or the lock lets a second send through.
  const mon = weekKey(at(2026, 9, 14));
  const sun = weekKey(at(2026, 9, 20));
  assert.strictEqual(mon, sun, 'Mon and Sun of the same week must share a key');

  const nextMon = weekKey(at(2026, 9, 21));
  assert.notStrictEqual(sun, nextMon, 'a new week must get a new key');
});

test('the week key survives a year boundary', () => {
  const a = weekKey(at(2026, 12, 31));
  const b = weekKey(at(2027, 1, 1));
  assert.match(a, /^\d{4}-W\d{2}$/);
  assert.match(b, /^\d{4}-W\d{2}$/);
  // 31 Dec 2026 and 1 Jan 2027 are both a Thursday/Friday of the SAME ISO week.
  assert.strictEqual(a, b, 'the turn of the year must not split one week in two');
});
