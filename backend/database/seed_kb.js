// ─────────────────────────────────────────────────────────────────────────
//  Support-bot knowledge base — starter articles + embeddings.
//  Run AFTER migrate_support_kb.js:   node database/seed_kb.js
//
//  Idempotent: upserts by `slug`. If an article's title / variants / answer
//  change, its embedding is reset to NULL and re-embedded in the same run, so
//  editing content here and re-running keeps the vectors correct.
//
//  Every `answer` is the ground truth the bot is allowed to say — keep them
//  accurate, concise, and on-brand. `question_variants` are how real users
//  phrase the question (folded into the embedded text to boost retrieval).
// ─────────────────────────────────────────────────────────────────────────
require('dotenv').config({ path: '../.env' });
const pool = require('../src/config/database');
const { embedText, toVectorLiteral, hasKey } = require('../src/services/embeddingService');

// Text we embed per article: title + the ways people ask it + the answer +
// keywords. Retrieval matches a user's question against THIS, so variants matter.
const kbEmbeddingText = (a) => [
  a.title,
  ...(a.question_variants || []),
  a.answer,
  ...(a.keywords || []),
].filter(Boolean).join('. ').slice(0, 8000);

const ARTICLES = [
  // ── COINS & PAYMENTS ────────────────────────────────────────────────────
  {
    slug: 'what-are-coins', category: 'coins', priority: 8,
    title: 'What coins are and what they pay for',
    question_variants: ['what are coins', 'what do coins do', 'what is the point of coins', 'why do I need coins'],
    keywords: ['currency', 'balance', 'wallet'],
    answer: "Coins are Hallune's in-app currency for AI generation. Turning a dream into an AI image or video costs coins. Text-only dreams are always free, and every account gets a free daily quota of AI images. You can top up anytime in the Coin Store.",
    action_label: 'Open Coin Store', action_route: 'coins',
  },
  {
    slug: 'coin-prices', category: 'coins', priority: 9,
    title: 'Coin pack prices',
    question_variants: ['how much do coins cost', 'coin prices', 'how much is a coin pack', 'what are the coin packs'],
    keywords: ['price', 'rupees', 'inr', 'packs', 'buy'],
    answer: "There are four coin packs: Starter — 30 coins for ₹49, Popular — 100 coins for ₹169, Best Value — 250 coins for ₹399, and Mega — 600 coins for ₹899. Bigger packs cost less per coin. Prices and the exact ₹/coin are shown live in the Coin Store.",
    action_label: 'Open Coin Store', action_route: 'coins',
  },
  {
    slug: 'ai-costs', category: 'coins', priority: 9,
    title: 'How many coins AI images and videos cost',
    question_variants: ['how much does an AI image cost', 'how many coins for a video', 'cost of AI generation', 'price to generate a dream'],
    keywords: ['image', 'video', 'generation', 'cost'],
    answer: "An AI image costs 10 coins. A dream with video costs 30 coins in total (video always includes its image). Every account also gets a small number of free AI images each day — while your free quota lasts, images cost nothing. The exact cost and your free images remaining are shown on the create screen before you post.",
    action_label: 'Create a dream', action_route: 'create',
  },
  {
    slug: 'free-image-quota', category: 'coins', priority: 7,
    title: 'Free daily AI image quota',
    question_variants: ['are there free images', 'free AI generations', 'how many free images per day', 'do I get free dreams'],
    keywords: ['free', 'quota', 'daily', 'limit'],
    answer: "Yes — every account gets a few free AI images per day. While you have free images left, generating an image costs 0 coins, and the create screen shows how many you have remaining today. The quota resets daily. AI videos always use coins.",
    action_label: 'Create a dream', action_route: 'create',
  },
  {
    slug: 'signup-bonus', category: 'coins', priority: 6,
    title: 'The welcome coin bonus for new accounts',
    question_variants: ['do I get free coins', 'welcome bonus', 'new account coins', 'signup bonus coins'],
    keywords: ['bonus', 'welcome', 'gift', 'starter'],
    answer: "New accounts receive a one-time welcome bonus of 30 coins, credited automatically when you sign up. It's a one-time gift per account, so it won't be granted again on future logins.",
    action_label: 'Open Coin Store', action_route: 'coins',
  },
  {
    slug: 'payment-failed', category: 'coins', priority: 10,
    title: 'Payment failed or money deducted but no coins',
    question_variants: ['my payment failed', 'money deducted but no coins', 'paid but didnt get coins', 'coins not added after payment', 'razorpay payment issue'],
    keywords: ['razorpay', 'charge', 'debited', 'failed', 'refund', 'pending'],
    answer: "Coins are credited only after our server cryptographically verifies the payment with Razorpay, so a genuine success always lands the coins. If money left your account but coins didn't appear, it's usually a pending or auto-reversed authorization — banks typically release these within 5–7 business days. Reopen the Coin Store to let your balance re-sync first; if it's still missing after a few minutes, share your payment date and the last 4 digits of the Razorpay payment id and a human agent will trace it.",
    action_label: 'Talk to a human', action_route: 'support-human',
  },
  {
    slug: 'refunds', category: 'policy', priority: 7,
    title: 'Refund policy for coins',
    question_variants: ['can I get a refund', 'refund my coins', 'money back', 'are coins refundable'],
    keywords: ['refund', 'chargeback', 'non-refundable'],
    answer: "Coins are non-refundable once purchased, since they unlock AI generation immediately. If you were charged but never received coins, that's a payment issue we'll always fix — that's different from a refund. For a genuine billing error, a human agent can review it.",
    action_label: 'Talk to a human', action_route: 'support-human',
  },

  // ── AI GENERATION ───────────────────────────────────────────────────────
  {
    slug: 'how-to-create-dream', category: 'ai', priority: 8,
    title: 'How to create a dream',
    question_variants: ['how do I create a dream', 'how to post a dream', 'record a dream', 'add a new dream'],
    keywords: ['create', 'record', 'mic', 'post', 'new'],
    answer: "Tap the microphone button in the tab bar (or the New Dream button on the web). Speak or type your dream — Hallune transcribes it, then optionally generates a surreal AI image or video. Choose Post publicly, Post anonymously, or Save to profile, then post.",
    action_label: 'Create a dream', action_route: 'create',
  },
  {
    slug: 'ai-image-failed', category: 'ai', priority: 8,
    title: "AI image or video didn't appear or failed",
    question_variants: ['my image didnt generate', 'AI generation failed', 'no image on my dream', 'dream has no picture', 'generation error'],
    keywords: ['failed', 'error', 'missing', 'blank', 'stuck'],
    answer: "AI generation runs on our server and usually finishes in a few seconds for images. If it failed, no coins are charged for a failed generation. First pull to refresh the dream. If the image still doesn't appear, the prompt may have been blocked by safety filters, or the service was briefly busy — try generating again. If it keeps failing, let a human agent know.",
    action_label: 'Talk to a human', action_route: 'support-human',
  },
  {
    slug: 'video-rendering', category: 'ai', priority: 6,
    title: 'AI video is still rendering',
    question_variants: ['where is my video', 'video not showing', 'video still loading', 'how long does a video take'],
    keywords: ['video', 'rendering', 'processing', 'slow'],
    answer: "AI videos render after the image and can take up to about a minute. The post appears right away and the video drops in automatically once it's ready — you don't need to wait on the screen. If it's been several minutes, refresh the dream to pull the finished video.",
  },
  {
    slug: 'not-enough-coins', category: 'coins', priority: 7,
    title: '"Not enough coins" when generating',
    question_variants: ['not enough coins error', 'cant afford generation', 'need more coins', 'insufficient coins'],
    keywords: ['insufficient', 'balance', 'top up'],
    answer: "That means the generation costs more coins than your current balance — an AI image is 10 coins and a video is 30. Top up in the Coin Store, switch to a text-only dream (always free), or use an AI image while you still have free daily images left.",
    action_label: 'Open Coin Store', action_route: 'coins',
  },

  // ── ACCOUNT & AUTH ──────────────────────────────────────────────────────
  {
    slug: 'login-otp', category: 'account', priority: 9,
    title: "Email verification code (OTP) isn't arriving",
    question_variants: ['otp not received', 'verification email not coming', 'no code in email', 'cant verify email', 'didnt get the code'],
    keywords: ['otp', 'code', 'email', 'verify', 'spam'],
    answer: "Signing up requires a 6-digit code sent to your email. If it hasn't arrived: check your spam/promotions folder, make sure the email address is typed correctly, wait a minute, then tap Resend. Codes expire after a short window, so use the newest one. If nothing arrives after a couple of tries, a human agent can help.",
    action_label: 'Talk to a human', action_route: 'support-human',
  },
  {
    slug: 'forgot-password', category: 'account', priority: 8,
    title: 'Reset a forgotten password',
    question_variants: ['forgot my password', 'reset password', 'cant log in password', 'change my password'],
    keywords: ['reset', 'forgot', 'recover', 'password'],
    answer: "Use \"Forgot password?\" on the login screen, or Settings → Change Password. We email you a code to reset it. Enter the code and choose a new password of at least 8 characters. Check spam if the email is slow to arrive.",
    action_label: 'Reset password', action_route: 'forgot-password',
  },
  {
    slug: 'username-rules', category: 'account', priority: 5,
    title: 'Username rules and changing your username',
    question_variants: ['change my username', 'username rules', 'what usernames are allowed', 'username taken'],
    keywords: ['username', 'handle', 'name', 'change'],
    answer: "Usernames are 5–20 characters and can use lowercase letters, numbers, and underscores. They must include at least one letter, so a username can't be all numbers or all symbols. Some reserved and look-alike names are blocked to prevent impersonation. You can change your username from Edit Profile (once every 30 days).",
    action_label: 'Open Settings', action_route: 'settings',
  },
  {
    slug: 'phone-optional', category: 'account', priority: 4,
    title: 'Is a phone number required to sign up?',
    question_variants: ['do I need a phone number', 'is phone required', 'sign up without phone', 'skip phone number'],
    keywords: ['phone', 'mobile', 'optional', 'register'],
    answer: "No — the phone number is optional at sign-up. You only need a valid email (which you verify with a code) and a password. You can leave the mobile number field blank and continue.",
  },
  {
    slug: 'delete-account', category: 'account', priority: 8,
    title: 'Delete your account',
    question_variants: ['how do I delete my account', 'delete my account', 'remove my account', 'close account',
      'erase my data', 'permanently remove my profile', 'remove my profile for good', 'delete my profile',
      'wipe my account and data'],
    keywords: ['delete', 'remove', 'close', 'erase', 'gdpr', 'permanently', 'profile', 'wipe'],
    answer: "Go to Settings → Danger Zone → Delete Account. This permanently removes your dreams, messages, and all associated data, and it cannot be undone. If you only want a break, logging out keeps everything intact for when you return.",
    action_label: 'Open Settings', action_route: 'settings',
  },

  // ── PRIVACY & ANONYMITY ─────────────────────────────────────────────────
  {
    slug: 'private-vs-public', category: 'privacy', priority: 8,
    title: 'Private vs public dreams — who can see them',
    question_variants: ['are my dreams private', 'who can see my dreams', 'difference between public and private', 'keep a dream private'],
    keywords: ['private', 'public', 'visibility', 'save to profile'],
    answer: "You choose visibility on every dream. \"Save to profile\" keeps it private — only you can ever see it. \"Post publicly\" shares it to the feed, matching, and the Dream Map. Private dreams never appear anywhere but your own journal. You can also manage defaults in Settings → Public Settings.",
    action_label: 'Open Settings', action_route: 'settings',
  },
  {
    slug: 'anonymous-posting', category: 'privacy', priority: 7,
    title: 'Posting a dream anonymously',
    question_variants: ['post anonymously', 'hide my name on a dream', 'anonymous dream', 'post without my username'],
    keywords: ['anonymous', 'hidden', 'identity', 'mask'],
    answer: "When creating a dream, choose \"Post anonymously.\" The dream is still public, but your username, avatar, and identity are never shown — on the post or on any comments you make on it. Anonymous dreams are never pinned to the Dream Map, since that would reveal your area.",
    action_label: 'Create a dream', action_route: 'create',
  },
  {
    slug: 'dream-map', category: 'privacy', priority: 6,
    title: 'The Dream Map and controlling your pin',
    question_variants: ['what is the dream map', 'remove my dream from the map', 'map pin', 'dont show my location', 'opt out of map'],
    keywords: ['map', 'location', 'pin', 'globe', 'gps'],
    answer: "The Dream Map shows public, named dreams as glowing dots near where they were posted. When you create a public dream you can toggle \"Pin on the Dream Map\" on or off. Anonymous and private dreams are never pinned. Pins (and the match arcs between them) fade off the map after 48 hours.",
    action_label: 'Open the map', action_route: 'map',
  },
  {
    slug: 'profile-visibility', category: 'privacy', priority: 5,
    title: 'Who can find your profile',
    question_variants: ['who can see my profile', 'hide my profile', 'make profile private', 'stop showing in search'],
    keywords: ['profile', 'discover', 'search', 'public profile'],
    answer: "By default others can discover your profile in search and see your public dreams. You can turn off Public Profile, hide yourself from the feed, or disable matching in Settings → Public Settings. Private dreams stay private regardless of these settings.",
    action_label: 'Open Settings', action_route: 'settings',
  },

  // ── MATCHING & MESSAGING ────────────────────────────────────────────────
  {
    slug: 'how-matching-works', category: 'matching', priority: 8,
    title: 'How dream matching works',
    question_variants: ['how does matching work', 'how do I get matches', 'dream matches explained', 'why no matches'],
    keywords: ['match', 'similar', 'symbols', 'connect'],
    answer: "When you post a public dream, Hallune compares its symbols and themes with other dreamers. If you share a strong overlap (around 85%+), you both get matched and notified. Open Messages → Dream matches to see them. If you have no matches yet, posting more public dreams increases your chances.",
    action_label: 'See your matches', action_route: 'matches',
  },
  {
    slug: 'message-requests', category: 'messaging', priority: 6,
    title: 'Message requests and who can message you',
    question_variants: ['who can message me', 'message requests', 'someone messaged me', 'accept a message'],
    keywords: ['requests', 'dm', 'message', 'accept', 'decline'],
    answer: "Anyone can send you a message request, which appears under Messages → Requests for you to Accept or Decline. People you've matched with can message you directly. Declining a request quietly stops them from reaching you.",
    action_label: 'Open Messages', action_route: 'messages',
  },
  {
    slug: 'block-report', category: 'moderation', priority: 7,
    title: 'Block or report someone',
    question_variants: ['how do I block someone', 'report a user', 'block a person', 'report harassment',
      'someone is bothering me', 'someone keeps messaging me and I want them to stop',
      'make someone stop messaging me', 'stop someone from contacting me', 'unwanted messages from a user'],
    keywords: ['block', 'report', 'abuse', 'harassment', 'safety', 'stop', 'unwanted', 'stalker'],
    answer: "Open the chat with that person, tap the ⋮ menu in the top-right, and choose Block or Report. Blocked users can no longer message you, and reports go straight to our moderation team. If you feel unsafe, block first — it takes effect immediately.",
    action_label: 'Open Messages', action_route: 'messages',
  },

  // ── MODERATION & CONTENT ────────────────────────────────────────────────
  {
    slug: 'post-in-moderation', category: 'moderation', priority: 6,
    title: "Why a public dream didn't appear in the feed",
    question_variants: ['my dream is not in the feed', 'post not showing publicly', 'dream held for review', 'why is my post private'],
    keywords: ['moderation', 'review', 'hidden', 'flagged', 'held'],
    answer: "Every public dream passes an automated safety check — on both the text and the generated image — before it shows in the feed. If something is flagged as unsafe, the dream is kept private to your profile instead of being published; it isn't deleted. If you believe a dream was held by mistake, a human agent can review it.",
    action_label: 'Talk to a human', action_route: 'support-human',
  },
  {
    slug: 'content-rules', category: 'policy', priority: 5,
    title: "What's allowed on Hallune",
    question_variants: ['content rules', 'what is not allowed', 'community guidelines', 'what can I post'],
    keywords: ['rules', 'guidelines', 'allowed', 'policy', 'nsfw'],
    answer: "Hallune is for sharing dreams. Public content must not include sexual, violent, hateful, or harmful material, and impersonation is not allowed. Automated moderation reviews public dreams and comments, and our team acts on reports. Anything you keep private is yours alone and isn't moderated.",
  },

  // ── TECHNICAL ───────────────────────────────────────────────────────────
  {
    slug: 'push-notifications', category: 'technical', priority: 6,
    title: "Push notifications aren't arriving",
    question_variants: ['not getting notifications', 'push notifications not working', 'no alerts', 'enable notifications'],
    keywords: ['push', 'notifications', 'alerts', 'silent'],
    answer: "Make sure notifications are enabled in Settings → Notifications inside Hallune and in your phone's system settings for the app. Muted conversations won't push. On some Android versions you must also grant the notification permission the first time it's requested — check your system app settings if you dismissed it.",
    action_label: 'Notification settings', action_route: 'settings/notifications',
  },
  {
    slug: 'app-slow-crash', category: 'technical', priority: 5,
    title: 'App is slow, frozen, or crashing',
    question_variants: ['app keeps crashing', 'app is slow', 'app frozen', 'app not loading', 'stuck on loading'],
    keywords: ['crash', 'slow', 'freeze', 'lag', 'loading', 'bug'],
    answer: "First try the basics: pull to refresh, close and reopen the app, and confirm you're on a stable connection. If it persists, update to the latest version and restart your device. If a specific screen reliably breaks, report a bug from Help & Support with what you were doing — that goes straight to our team.",
    action_label: 'Report a bug', action_route: 'support-bug',
  },
];

async function upsert(a) {
  await pool.query(
    `INSERT INTO kb_articles
       (slug, category, title, question_variants, answer, keywords, action_label, action_route, priority, source, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'authored',NOW())
     ON CONFLICT (slug) DO UPDATE SET
       category = EXCLUDED.category,
       title = EXCLUDED.title,
       question_variants = EXCLUDED.question_variants,
       answer = EXCLUDED.answer,
       keywords = EXCLUDED.keywords,
       action_label = EXCLUDED.action_label,
       action_route = EXCLUDED.action_route,
       priority = EXCLUDED.priority,
       updated_at = NOW(),
       -- Re-embed only when the retrievable content actually changed.
       embedding = CASE
         WHEN kb_articles.title IS DISTINCT FROM EXCLUDED.title
           OR kb_articles.answer IS DISTINCT FROM EXCLUDED.answer
           OR kb_articles.question_variants IS DISTINCT FROM EXCLUDED.question_variants
           OR kb_articles.keywords IS DISTINCT FROM EXCLUDED.keywords
         THEN NULL ELSE kb_articles.embedding END`,
    [a.slug, a.category, a.title, a.question_variants || [], a.answer,
     a.keywords || [], a.action_label || null, a.action_route || null, a.priority || 0]
  );
}

(async () => {
  console.log(`Seeding ${ARTICLES.length} KB articles…`);
  const slugs = new Set();
  for (const a of ARTICLES) {
    if (slugs.has(a.slug)) throw new Error(`Duplicate slug: ${a.slug}`);
    slugs.add(a.slug);
    await upsert(a);
  }
  console.log('✓ Upserted articles.');

  if (!hasKey()) {
    console.warn('⚠ GEMINI_API_KEY not set — articles stored but NOT embedded. Retrieval will be keyword-only until embedded.');
    process.exit(0);
  }

  const { rows } = await pool.query(
    'SELECT id, slug, title, question_variants, answer, keywords FROM kb_articles WHERE embedding IS NULL'
  );
  console.log(`Embedding ${rows.length} article(s) needing vectors…`);
  let ok = 0;
  for (const a of rows) {
    try {
      const vec = await embedText(kbEmbeddingText(a));
      if (vec) {
        await pool.query('UPDATE kb_articles SET embedding = $1::vector WHERE id = $2', [toVectorLiteral(vec), a.id]);
        ok++;
      } else {
        console.log('  no vector for', a.slug);
      }
    } catch (e) {
      console.log('  skip', a.slug, '-', e.message);
    }
    await new Promise((r) => setTimeout(r, 120)); // gentle throttle (free tier)
  }
  const total = await pool.query('SELECT COUNT(*) c, COUNT(embedding) e FROM kb_articles WHERE is_active = true');
  console.log(`✓ Embedded ${ok}/${rows.length}. KB now: ${total.rows[0].c} active articles, ${total.rows[0].e} with embeddings.`);
  process.exit(0);
})().catch((e) => { console.error('Seed error:', e.message); process.exit(1); });
