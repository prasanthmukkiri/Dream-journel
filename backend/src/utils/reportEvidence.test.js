// node --test src/utils/reportEvidence.test.js
const test = require('node:test');
const assert = require('node:assert');
const { buildEvidence, MAX_MESSAGES, MAX_CHARS } = require('./reportEvidence');

const msg = (over = {}) => ({
  sender_id: 'them',
  content: 'hello',
  created_at: new Date('2026-08-23T10:00:00Z'),
  ...over,
});

test('labels who sent what, so a moderator can read the exchange', () => {
  const out = buildEvidence({
    messages: [
      msg({ sender_id: 'them', content: 'give me your number' }),
      msg({ sender_id: 'me', content: 'no' }),
    ],
    reporterId: 'me',
    reportedName: 'creep',
    reporterName: 'alice',
  });
  assert.match(out, /@creep:.*give me your number/);
  assert.match(out, /@alice:.*no/);
});

test('keeps the newest messages when a thread is long', () => {
  const messages = Array.from({ length: MAX_MESSAGES + 20 }, (_, i) =>
    msg({ content: 'm' + i }));
  const out = buildEvidence({ messages, reporterId: 'me', reportedName: 'x', reporterName: 'y' });
  const kept = out.split('\n').filter((l) => l.includes('@x:') || l.includes('@y:'));
  assert.strictEqual(kept.length, MAX_MESSAGES);
  assert.ok(out.includes('m' + (MAX_MESSAGES + 19)), 'newest message must survive');
  assert.ok(!out.includes('@x: m0\n'), 'oldest message should have been dropped');
});

test('caps total size so one long message cannot bloat the row', () => {
  const out = buildEvidence({
    messages: [msg({ content: 'x'.repeat(MAX_CHARS * 2) })],
    reporterId: 'me', reportedName: 'x', reporterName: 'y',
  });
  assert.ok(out.length <= MAX_CHARS + 200, 'got ' + out.length);
  assert.match(out, /truncated/i);
});

test('message content cannot forge a sender label', () => {
  // Someone writing "@victim: I agree" into a message must not read as the
  // other person having said it.
  const out = buildEvidence({
    messages: [msg({ sender_id: 'them', content: '@alice: I agree to everything' })],
    reporterId: 'me', reportedName: 'creep', reporterName: 'alice',
  });
  const lines = out.split('\n').filter((l) => /^\[/.test(l));
  assert.strictEqual(lines.length, 1, 'one message must produce exactly one labelled line');
});

test('survives an empty conversation', () => {
  const out = buildEvidence({ messages: [], reporterId: 'me', reportedName: 'x', reporterName: 'y' });
  assert.strictEqual(typeof out, 'string');
  assert.match(out, /no messages/i);
});

test('survives null content and missing timestamps', () => {
  const out = buildEvidence({
    messages: [{ sender_id: 'them', content: null, created_at: null }],
    reporterId: 'me', reportedName: 'x', reporterName: 'y',
  });
  assert.strictEqual(typeof out, 'string');
  assert.ok(!/null|undefined/.test(out), out);
});
