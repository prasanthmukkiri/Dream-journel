const rateLimit = require('express-rate-limit');

// The true client IP. Behind Cloudflare, req.ip resolves to a Cloudflare edge
// node (so every visitor would share one rate-limit bucket); Cloudflare puts the
// real visitor IP in `CF-Connecting-IP`. When Cloudflare isn't in front (local /
// direct Railway) that header is absent and we fall back to req.ip — so this is
// a no-op until Cloudflare is added, and correct once it is.
const clientIp = (req) => req.headers['cf-connecting-ip'] || req.ip;

// Coarse per-IP safety net (DoS guard). The real abuse protection is the
// per-endpoint limiters below (auth/purchase/spend/dream). Kept generous so a
// normal session — or an admin dashboard that fires many calls per load, or
// several users behind one shared/NAT IP — isn't blocked. /health is never counted.
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'development' ? 100000 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests' },
  keyGenerator: (req) => clientIp(req),
  skip: (req) => req.path === '/health',
  skipSuccessfulRequests: false,
});

// A single signup already costs 3 auth calls (send-OTP → verify → register), and
// real users resend codes, mistype an OTP, or retry a taken username — so a limit
// of 5 locked people out mid-signup. It's also per-IP, and on mobile carrier NAT
// (esp. India) many users share one IP. 30/15min stops scripted abuse and slow
// brute-force (8+ char passwords make 30 guesses meaningless) while leaving real
// onboarding plenty of headroom.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'development' ? 1000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' },
  keyGenerator: (req) => `auth:${clientIp(req)}`,
});

const dreamCreateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests' },
  keyGenerator: (req) => `dream:${req.user?.id || clientIp(req)}`,
});

// Coin purchases: per-user, conservative — verification is expensive and abuse-prone.
const purchaseLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: process.env.NODE_ENV === 'development' ? 1000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many purchase attempts. Please try again later.' },
  keyGenerator: (req) => `purchase:${req.user?.id || clientIp(req)}`,
});

// Coin spends (generation/contest): per-user, prevents scripted draining.
const spendLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: process.env.NODE_ENV === 'development' ? 1000 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Slow down.' },
  keyGenerator: (req) => `spend:${req.user?.id || clientIp(req)}`,
});

// AI generation burst guard. The daily allowance and the coin cost are the real
// limits; this only stops a scripted flood from firing many paid Stability calls
// at once. Counts ONLY requests that actually ask for AI media, so ordinary
// text posts are never blocked by it. Mount AFTER authenticateToken so the key
// is the account, not a shared/NAT IP.
const aiGenerateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: process.env.NODE_ENV === 'development' ? 1000 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many AI generations in a short time. Please wait a bit.' },
  keyGenerator: (req) => `ai:${req.user?.id || clientIp(req)}`,
  skip: (req) => !(req.body?.withImage || req.body?.withVideo),
});

// Ordinary posting (no AI): stops feed flooding.
const postCreateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: process.env.NODE_ENV === 'development' ? 10000 : 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'You are posting too quickly. Please wait a bit.' },
  keyGenerator: (req) => `post:${req.user?.id || clientIp(req)}`,
});

// Support assistant. Every ask costs an embedding + an LLM call, so this caps
// spend and scripted abuse without getting in a real user's way — an actual
// support conversation is a handful of questions, not dozens a minute.
const supportAskLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: process.env.NODE_ENV === 'development' ? 1000 : 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many questions at once. Please wait a moment.' },
  keyGenerator: (req) => `support:${req.user?.id || clientIp(req)}`,
});

module.exports = {
  globalLimiter, authLimiter, dreamCreateLimiter, purchaseLimiter, spendLimiter,
  aiGenerateLimiter, postCreateLimiter, supportAskLimiter,
};
