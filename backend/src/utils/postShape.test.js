// node --test "src/**/*.test.js"
//
// The anonymity contract is the one promise this product makes that cannot be
// walked back: once an author is named, it cannot be un-named. GET
// /api/dreams/matches shipped without it and named anonymous authors to anyone
// they matched with. These tests exist so that cannot regress silently again.
const test = require('node:test');
const assert = require('node:assert');
const { shapePost, maskAnonymousRow } = require('./postShape');

const row = (over = {}) => ({
  id: 'd1',
  user_id: 'u-author',
  username: 'realname',
  avatar_url: 'https://cdn/avatar.png',
  is_anonymous: false,
  title: 'A dream',
  transcript: 'text',
  ...over,
});

test('maskAnonymousRow hides author id, name and avatar on an anonymous dream', () => {
  const out = maskAnonymousRow(row({ is_anonymous: true }));
  assert.strictEqual(out.user_id, null);
  assert.strictEqual(out.username, null);
  assert.strictEqual(out.avatar_url, null);
});

test('maskAnonymousRow keeps the dream itself intact', () => {
  const out = maskAnonymousRow(row({ is_anonymous: true }));
  assert.strictEqual(out.title, 'A dream');
  assert.strictEqual(out.transcript, 'text');
  assert.strictEqual(out.id, 'd1');
});

test('maskAnonymousRow leaves a named dream untouched', () => {
  const out = maskAnonymousRow(row());
  assert.strictEqual(out.user_id, 'u-author');
  assert.strictEqual(out.username, 'realname');
  assert.strictEqual(out.avatar_url, 'https://cdn/avatar.png');
});

test('maskAnonymousRow does not mutate its input', () => {
  const original = row({ is_anonymous: true });
  maskAnonymousRow(original);
  assert.strictEqual(original.username, 'realname', 'the caller’s row was mutated');
});

test('maskAnonymousRow survives null and undefined', () => {
  assert.strictEqual(maskAnonymousRow(null), null);
  assert.strictEqual(maskAnonymousRow(undefined), undefined);
});

// shapePost is the preferred path; these pin the same promise there so the two
// cannot drift apart.
test('shapePost hides the author of an anonymous dream', () => {
  const out = shapePost(row({ is_anonymous: true }));
  assert.strictEqual(out.author_id, null);
  assert.strictEqual(out.author, 'Anonymous');
  assert.strictEqual(out.author_avatar, null);
  assert.strictEqual(out.is_anonymous, true);
});

test('shapePost names the author of a normal dream', () => {
  const out = shapePost(row());
  assert.strictEqual(out.author_id, 'u-author');
  assert.strictEqual(out.author, 'realname');
  assert.strictEqual(out.is_anonymous, false);
});

test('no shaped field anywhere carries the author of an anonymous dream', () => {
  // Belt and braces: scan the whole serialised payload rather than named keys,
  // so a future field that happens to include the username is caught too.
  const secret = 'supersecretusername';
  const shaped = JSON.stringify(shapePost(row({ is_anonymous: true, username: secret })));
  const masked = JSON.stringify(maskAnonymousRow(row({ is_anonymous: true, username: secret })));
  assert.ok(!shaped.includes(secret), 'shapePost leaked the username');
  assert.ok(!masked.includes(secret), 'maskAnonymousRow leaked the username');
});
