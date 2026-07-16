// ── ECHO Assistant knowledge base ────────────────────────────────────────────
// First-line customer support: instant answers to the questions users actually
// ask, with keyword scoring for free-text matching. Anything it can't answer
// escalates to the human support thread. KEEP IN SYNC with
// mobile/src/utils/supportKB.js.

export const KB = [
  {
    id: 'coins',
    chip: '🪙 Coins & payments',
    keywords: ['coin', 'coins', 'payment', 'pay', 'buy', 'purchase', 'razorpay', 'money', 'price', 'balance', 'wallet', 'top up', 'topup'],
    answer: 'Coins power AI dream visuals. Buy them in the Coin Store (tap the 🪙 pill). Payments are processed securely by Razorpay, and coins land in your wallet instantly. Your full transaction history is at the bottom of the Coin Store. Image dreams have a FREE daily quota — videos always use coins.',
  },
  {
    id: 'payment-failed',
    chip: '💳 Payment problem',
    keywords: ['payment failed', 'money deducted', 'coins not credited', 'not credited', 'charged', 'deducted', 'refund', 'failed', 'transaction failed', 'stuck'],
    answer: 'If money was taken but coins didn’t arrive: 1) Check the Coin Store’s Recent Activity — credits can take a minute. 2) If an AI generation fails, coins are auto-refunded (look for a "Refund" row). 3) Still missing? Message our support team below with the approximate time of payment — we can see the payment on our side and will credit you manually.',
    escalateHint: true,
  },
  {
    id: 'ai',
    chip: '🎨 AI images & videos',
    keywords: ['ai', 'image', 'video', 'generate', 'generation', 'visual', 'picture', 'art', 'not generating', 'slow'],
    answer: 'When you post a dream you can choose Text only (free), AI Image (free daily quota, then coins), or Image + Video (coins). The image takes a few seconds; the video renders in the background for up to a minute and appears on the dream automatically. If a generation fails, your coins are refunded automatically.',
  },
  {
    id: 'matching',
    chip: '✨ Dream matching',
    keywords: ['match', 'matches', 'matching', 'similar dream', 'same dream', 'connect', 'lightning'],
    answer: 'When you post a PUBLIC dream, ECHO compares its symbols with everyone else’s. If two dreams overlap 85% or more, both dreamers get matched + notified, appear in each other’s Matches, and can message directly. On the Dream Map, matched dreams are joined by a lightning line.',
  },
  {
    id: 'map',
    chip: '🌍 Dream Map',
    keywords: ['map', 'globe', 'location', 'dot', 'pin', 'world'],
    answer: 'The Dream Map shows public (non-anonymous) dreams as glowing dots where they were dreamt — tap a dot to view the dream. Your location is only attached if you allow it when posting, and NEVER for anonymous or private dreams. You can turn the map pin off per-post.',
  },
  {
    id: 'privacy',
    chip: '🔒 Privacy & anonymity',
    keywords: ['privacy', 'private', 'anonymous', 'anonymity', 'hide', 'who can see', 'visible', 'location privacy'],
    answer: 'Private dreams are visible only to you. Anonymous posts hide your name and avatar everywhere — feed, comments, notifications, and the map (anonymous dreams never appear there). You can also turn off Public Profile, Show in Feed, and Dream Matching in Settings → Public Settings.',
  },
  {
    id: 'messages',
    chip: '💬 Messages & requests',
    keywords: ['message', 'chat', 'dm', 'request', 'block', 'mute', 'report user', 'spam'],
    answer: 'Strangers must send a message request you can Accept or Decline; dream-matched users can message you directly. In any chat, the ⋮ menu lets you mute, clear, delete, block, or report. Blocked users can’t message you at all.',
  },
  {
    id: 'account',
    chip: '👤 Account & login',
    keywords: ['password', 'forgot', 'login', 'log in', 'sign in', 'email', 'change username', 'username', 'account', 'otp', '2fa', 'google'],
    answer: 'Forgot password? Use "Forgot password?" on the login screen — we email a 6-digit reset code. You can change your username once a month (Profile → Edit). Sign-in works with email+password, Google, or phone OTP — all reach the same account.',
  },
  {
    id: 'delete',
    chip: '🗑 Delete account',
    keywords: ['delete account', 'remove account', 'erase', 'delete my data', 'gdpr', 'close account'],
    answer: 'Settings → Help & Support → Delete Account permanently removes your dreams, messages, coins, and all data. This cannot be undone — coins are not refundable on deletion.',
  },
  {
    id: 'report',
    chip: '🚩 Report content',
    keywords: ['report', 'abuse', 'inappropriate', 'harass', 'nsfw', 'offensive', 'moderation'],
    answer: 'To report a dream, open it and use the ⋮ menu → Report. Comments have a Report link underneath. Reports go straight to our moderation team; repeat or serious violations lead to bans.',
  },
  {
    id: 'notifications',
    chip: '🔔 Notifications',
    keywords: ['notification', 'push', 'alert', 'not getting', 'silent'],
    answer: 'Notifications cover likes, comments, follows, matches, and messages. If pushes aren’t arriving: check Settings → Notifications is on, your phone’s system permission is granted, and remember muted chats never push.',
  },
];

// Score free text against the KB. Returns best entry or null.
export function matchKB(text) {
  const q = ` ${String(text).toLowerCase()} `;
  let best = null, bestScore = 0;
  for (const entry of KB) {
    let score = 0;
    for (const k of entry.keywords) {
      if (q.includes(k)) score += k.includes(' ') ? 3 : 1; // phrases weigh more
    }
    if (score > bestScore) { best = entry; bestScore = score; }
  }
  return bestScore >= 1 ? best : null;
}
