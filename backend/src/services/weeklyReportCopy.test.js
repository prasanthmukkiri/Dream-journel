// node --test "src/**/*.test.js"
//
// The property that matters most here is the NEGATIVE one: a person with
// nothing to show must never be sent "your week in dreams". A notification
// that is embarrassing or empty costs notification permission, and permission
// is not something you get back.
const test = require('node:test');
const assert = require('node:assert');
const { weeklyCopy } = require('./weeklyReportCopy');

test('a brand-new account with no dreams is never notified', () => {
  assert.strictEqual(weeklyCopy({ dreamsThisWeek: 0, dreamsTotal: 0 }), null);
});

test('a quiet week with no repeat falls back to the journal message', () => {
  const r = weeklyCopy({ dreamsThisWeek: 0, dreamsTotal: 6, allRecurring: [] });
  assert.strictEqual(r.kind, 'journal');
  assert.match(r.body, /6 dreams recorded/);
});

test('a two-dream journal is not called a pattern, but is still worth a look', () => {
  // One repeat across two dreams is a coincidence, so it must NOT claim a
  // pattern — it falls through to the plainer journal message instead.
  const r = weeklyCopy({ dreamsThisWeek: 0, dreamsTotal: 2, allRecurring: [{ label: 'water', count: 2 }] });
  assert.strictEqual(r.kind, 'journal');
  assert.match(r.body, /2 dreams recorded/);
});

test('a single dream ever is never notified', () => {
  // A report built from one dream has no pattern in it, and the message would
  // be identical every week. They need the morning reminder, not this.
  assert.strictEqual(weeklyCopy({ dreamsThisWeek: 0, dreamsTotal: 1 }), null);
  assert.strictEqual(weeklyCopy({ dreamsThisWeek: 0, dreamsTotal: 1, allRecurring: [] }), null);
});

test('a quiet week with a real repeat surfaces the pattern', () => {
  const r = weeklyCopy({ dreamsThisWeek: 0, dreamsTotal: 9, allRecurring: [{ label: 'falling', count: 3 }] });
  assert.strictEqual(r.kind, 'pattern');
  assert.match(r.body, /falling/);
  assert.match(r.body, /3/);
});

test('a week with a repeated symbol leads with that symbol', () => {
  const r = weeklyCopy({
    dreamsThisWeek: 4, dreamsTotal: 20, topMood: 'mysterious',
    weekSymbols: [{ label: 'water', count: 3 }, { label: 'door', count: 1 }],
  });
  assert.strictEqual(r.kind, 'recap');
  assert.match(r.body, /water came back 3 times/);
});

test('a week with no repeat falls back to the dominant mood', () => {
  const r = weeklyCopy({
    dreamsThisWeek: 3, dreamsTotal: 12, topMood: 'restless',
    weekSymbols: [{ label: 'train', count: 1 }],
  });
  assert.match(r.body, /3 dreams, mostly restless/);
});

test('a week with neither repeat nor mood still says something true', () => {
  const r = weeklyCopy({ dreamsThisWeek: 2, dreamsTotal: 2, weekSymbols: [], topMood: null });
  assert.strictEqual(r.kind, 'recap');
  assert.match(r.body, /You recorded 2 dreams this week/);
});

test('singular and plural both read correctly', () => {
  const one = weeklyCopy({ dreamsThisWeek: 1, dreamsTotal: 1, weekSymbols: [], topMood: null });
  assert.match(one.body, /You recorded 1 dream this week/, 'must not say "1 dreams"');

  const twice = weeklyCopy({
    dreamsThisWeek: 2, dreamsTotal: 5,
    weekSymbols: [{ label: 'sea', count: 2 }],
  });
  assert.match(twice.body, /came back 2 times/);
});

test('garbage input degrades to null rather than throwing', () => {
  // Called per user in a loop; one bad row must not take out the whole run.
  assert.strictEqual(weeklyCopy(), null);
  assert.strictEqual(weeklyCopy({}), null);
  assert.strictEqual(weeklyCopy({ dreamsThisWeek: null, dreamsTotal: 'x', weekSymbols: 'nope' }), null);
});

test('every message fits a notification and names something concrete', () => {
  const cases = [
    { dreamsThisWeek: 5, dreamsTotal: 30, weekSymbols: [{ label: 'ocean', count: 4 }] },
    { dreamsThisWeek: 2, dreamsTotal: 9, topMood: 'euphoric', weekSymbols: [] },
    { dreamsThisWeek: 1, dreamsTotal: 1, weekSymbols: [] },
    { dreamsThisWeek: 0, dreamsTotal: 11, allRecurring: [{ label: 'stairs', count: 5 }] },
  ];
  for (const c of cases) {
    const r = weeklyCopy(c);
    assert.ok(r, 'expected a message');
    assert.ok(r.title.length <= 40, `title too long: ${r.title}`);
    assert.ok(r.body.length <= 120, `body too long: ${r.body}`);
    assert.ok(/\d/.test(r.body), `body should carry a real number: ${r.body}`);
  }
});

test('one dream in a week never says "mostly"', () => {
  // "1 dream, mostly terrified" — "mostly" needs something to be most OF.
  const r = weeklyCopy({ dreamsThisWeek: 1, dreamsTotal: 13, topMood: 'terrified', weekSymbols: [] });
  assert.doesNotMatch(r.body, /mostly/);
  assert.match(r.body, /One dream this week, and it was terrified/);
});
