// node --test "src/**/*.test.js"
//
// The dangerous property here is NOT "does it block bad content" — it fails
// open by design. It is that a fail-open must be DISTINGUISHABLE from a pass.
// When Groq decommissioned two models, both classifiers returned { safe: true }
// for ~10 days and nothing recorded that content had published unreviewed.
// These pin the `checked` flag that makes that case findable.
//
// Only the paths that need no network are exercised; the classifier's judgement
// is not something a unit test can assert.
const test = require('node:test');
const assert = require('node:assert');
const { isTextSafe, isImageSafe } = require('./moderationAI');

const withoutKey = async (fn) => {
  const saved = process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEY;
  try { return await fn(); } finally { if (saved !== undefined) process.env.GROQ_API_KEY = saved; }
};

test('a missing API key fails OPEN but is marked unchecked', async () => {
  await withoutKey(async () => {
    const r = await isTextSafe('a dream about flying over a city');
    assert.strictEqual(r.safe, true, 'must not block users when the key is absent');
    assert.strictEqual(r.checked, false, 'but it must not look like a pass');
  });
});

test('a missing API key marks image moderation unchecked too', async () => {
  await withoutKey(async () => {
    const r = await isImageSafe(Buffer.from([1, 2, 3]));
    assert.strictEqual(r.safe, true);
    assert.strictEqual(r.checked, false);
  });
});

// Empty input is the one case where safe+checked is honest: there is nothing to
// publish, so nothing went unreviewed. Getting this wrong would mark every
// text-only post as unchecked and bury the real ones in noise.
test('empty text is vacuously safe AND counts as checked', async () => {
  for (const v of ['', '   ', null, undefined]) {
    const r = await isTextSafe(v);
    assert.strictEqual(r.safe, true);
    assert.strictEqual(r.checked, true, `empty input ${JSON.stringify(v)} should not read as unchecked`);
  }
});

test('a missing image is vacuously safe AND counts as checked', async () => {
  for (const v of [null, undefined, Buffer.alloc(0)]) {
    const r = await isImageSafe(v);
    assert.strictEqual(r.safe, true);
    assert.strictEqual(r.checked, true);
  }
});

test('every return carries an explicit boolean `checked`', async () => {
  // Callers persist this straight into dreams.moderation_checked, so an
  // undefined would silently become NULL ("unknown") instead of false.
  await withoutKey(async () => {
    for (const r of [await isTextSafe('x'), await isTextSafe(''), await isImageSafe(null)]) {
      assert.strictEqual(typeof r.checked, 'boolean');
      assert.strictEqual(typeof r.safe, 'boolean');
    }
  });
});
