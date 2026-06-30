const rateLimit = require('express-rate-limit');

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
  skip: (req) => req.path === '/health',
  skipSuccessfulRequests: false,
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'development' ? 1000 : 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests' },
  keyGenerator: (req) => `auth:${req.ip}`,
});

const dreamCreateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests' },
  keyGenerator: (req) => `dream:${req.user?.id || req.ip}`,
});

// Coin purchases: per-user, conservative — verification is expensive and abuse-prone.
const purchaseLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: process.env.NODE_ENV === 'development' ? 1000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many purchase attempts. Please try again later.' },
  keyGenerator: (req) => `purchase:${req.user?.id || req.ip}`,
});

// Coin spends (generation/contest): per-user, prevents scripted draining.
const spendLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: process.env.NODE_ENV === 'development' ? 1000 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Slow down.' },
  keyGenerator: (req) => `spend:${req.user?.id || req.ip}`,
});

module.exports = { globalLimiter, authLimiter, dreamCreateLimiter, purchaseLimiter, spendLimiter };
