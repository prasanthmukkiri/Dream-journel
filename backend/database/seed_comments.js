// Launch seed, part 2: realistic comment threads on the 60 located dreams.
// - Comments come from OTHER personas (never the dream's author, never the 3
//   real accounts).
// - Some comments get 1-2 threaded replies (parent_comment_id).
// - Varied, warm, natural reactions; timestamps between the dream and now.
// - Updates each dream's comment_count. Idempotent: skips dreams that already
//   have comments.
//   RUN:  cd backend && node database/seed_comments.js
require('dotenv').config();
const pool = require('../src/config/database');

const REAL = ['prasanth_mukkiri', 'tanusha', 'badakow']; // never comment as these

// Top-level reactions — the kind of things people actually write under a dream.
const TOP = [
  "This gave me chills. The whole thing feels so real.",
  "Okay I got goosebumps reading this.",
  "I've had a dream almost exactly like this — it's uncanny.",
  "The detail about the water stayed with me all morning.",
  "Genuinely beautiful. Thank you for sharing this one.",
  "Do you get dreams like this often, or was it a one-off?",
  "What do you think it meant? I feel like there's something in it.",
  "Read this twice. The ending sat with me.",
  "This is so vivid I could almost see it while reading.",
  "I don't usually comment but this one deserved it.",
  "The part where everything froze — that's the scariest kind of dream.",
  "Something about this made me a little emotional, not gonna lie.",
  "How did you feel when you woke up? Peaceful or shaken?",
  "I love how specific this is. The little details make it.",
  "This reads like a short film. Incredible.",
  "Saving this one. It's stuck in my head now.",
  "Dreams about flying always mean something's changing, I think.",
  "The grandmother detail broke me a little.",
  "I get this exact feeling in dreams and could never put it into words. You did.",
  "Beautifully strange. My favourite kind of dream.",
  "This is why I love this app. Real dreams, no filter.",
  "Wow. The imagery here is on another level.",
  "I've stood in a place like that in a dream and never told anyone. Thank you.",
  "This felt less like a dream and more like a memory of somewhere I've never been.",
  "The last line hit different.",
  "Okay now I want to go back to sleep and try to find this place.",
  "So peaceful and so unsettling at the same time. How?",
  "I keep coming back to reread this.",
  "There's a whole story hidden in this. I feel it.",
  "This is the kind of dream you carry around for days.",
  "Reminds me of one I had as a kid. Same feeling exactly.",
  "The way you described the light — perfect.",
  "Did it feel like a warning or a comfort? I can't tell and I love that.",
  "Honestly poetic. You should write these down more.",
  "My heart did a thing reading the middle part.",
  "This is so tender. Thank you for trusting us with it.",
];

// Threaded replies — shorter, conversational, follow-ups.
const REPLIES = [
  "Right? I couldn't shake it either.",
  "Same here, honestly.",
  "Exactly what I was going to say.",
  "You put it better than I could.",
  "I felt this too.",
  "The grandmother part, especially.",
  "Yes! That's the detail that got me.",
  "Couldn't agree more.",
  "This whole thread is giving me goosebumps.",
  "Adding this to my saved too.",
  "I think it was a comfort, personally.",
  "Peaceful, I hope. For their sake.",
  "You're not alone in that one.",
  "I've never told anyone about a dream this similar. Wild.",
  "Rereading it now because of your comment.",
];

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((p) => p[1]);
const rndBetween = (start, end) => new Date(start.getTime() + Math.random() * (end.getTime() - start.getTime()));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // the 60 located seed dreams + their authors
  const dreams = (await pool.query(
    `SELECT d.id, d.user_id, d.created_at, u.username
     FROM dreams d JOIN users u ON u.id = d.user_id
     WHERE d.lat IS NOT NULL ORDER BY d.created_at`
  )).rows;
  // persona commenter pool (exclude the 3 real accounts)
  const personas = (await pool.query('SELECT id, username FROM users')).rows.filter((u) => !REAL.includes(u.username));
  console.log(`${dreams.length} dreams · ${personas.length} possible commenters\n`);

  const now = new Date();
  let totalComments = 0, dreamsDone = 0;

  for (const d of dreams) {
    // idempotent: skip if this dream already has comments
    const has = await pool.query('SELECT 1 FROM comments WHERE dream_id = $1 LIMIT 1', [d.id]);
    if (has.rows.length) { continue; }

    // weighted count: most dreams 1-3, a few get 4-5
    const r = Math.random();
    const n = r < 0.15 ? 1 : r < 0.55 ? 2 : r < 0.85 ? 3 : r < 0.96 ? 4 : 5;

    // Distinct participants for the whole thread (each persona appears at most
    // once per dream), and distinct reply lines — so nothing reads as duplicated.
    const roster = shuffle(personas.filter((p) => p.id !== d.user_id));
    const texts = shuffle(TOP);
    const replyLines = shuffle(REPLIES);
    let rosterIdx = 0, replyIdx = 0;
    let count = 0;

    for (let i = 0; i < n && rosterIdx < roster.length; i++) {
      const commenter = roster[rosterIdx++];
      const at = rndBetween(new Date(d.created_at), now);
      const c = await pool.query(
        `INSERT INTO comments (id, dream_id, user_id, content, created_at, score)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5) RETURNING id`,
        [d.id, commenter.id, texts[i], at, Math.floor(Math.random() * 6)]
      );
      count++;

      // ~35% get a reply from the NEXT distinct persona with a distinct line
      if (Math.random() < 0.35 && rosterIdx < roster.length && replyIdx < replyLines.length) {
        const replier = roster[rosterIdx++];
        const replyAt = rndBetween(at, now);
        await pool.query(
          `INSERT INTO comments (id, dream_id, user_id, content, parent_comment_id, created_at, score)
           VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6)`,
          [d.id, replier.id, replyLines[replyIdx++], c.rows[0].id, replyAt, Math.floor(Math.random() * 4)]
        );
        count++;
      }
    }

    await pool.query('UPDATE dreams SET comment_count = $1 WHERE id = $2', [count, d.id]);
    totalComments += count;
    dreamsDone++;
    process.stdout.write(`  ✓ @${d.username.padEnd(20)} +${count} comments\n`);
    await sleep(60);
  }

  console.log(`\nDone. ${totalComments} comments across ${dreamsDone} dreams (avg ${(totalComments / Math.max(dreamsDone, 1)).toFixed(1)}/dream).`);
  process.exit(0);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
