// ─────────────────────────────────────────────────────────────────────────
//  Reserved usernames — system handles, brand names, and famous people that
//  ordinary users may not register. Matched in CANONICAL form (see
//  utils/username.js) so leet/look-alike variants are also blocked.
//
//  This is a pragmatic curated list, not exhaustive. Move it to an
//  admin-managed DB table if you need to update it without a deploy.
// ─────────────────────────────────────────────────────────────────────────

// System / role / route names that must never be a public handle.
const SYSTEM = [
  'admin', 'administrator', 'root', 'superuser', 'sysadmin', 'owner',
  'support', 'help', 'helpdesk', 'contact', 'info', 'feedback', 'abuse',
  'moderator', 'mod', 'staff', 'team', 'official', 'verified',
  'security', 'billing', 'payments', 'legal', 'privacy', 'press',
  'echo', 'echodream', 'echoteam', 'echoofficial', 'echoapp', 'echohq',
  'api', 'app', 'www', 'mail', 'smtp', 'ftp', 'login', 'register', 'signup',
  'auth', 'oauth', 'account', 'accounts', 'settings', 'notifications',
  'me', 'you', 'null', 'undefined', 'system', 'bot', 'service', 'noreply',
];

// Major brands / platforms (impersonation risk).
const BRANDS = [
  'google', 'apple', 'microsoft', 'amazon', 'meta', 'facebook', 'instagram',
  'whatsapp', 'youtube', 'netflix', 'spotify', 'twitter', 'tiktok', 'snapchat',
  'openai', 'anthropic', 'nvidia', 'tesla', 'paytm', 'phonepe', 'flipkart',
];

// Globally famous figures.
const FAMOUS_GLOBAL = [
  'elonmusk', 'jeffbezos', 'billgates', 'markzuckerberg', 'barackobama',
  'donaldtrump', 'cristianoronaldo', 'lionelmessi', 'leomessi', 'taylorswift',
  'beyonce', 'rihanna', 'kimkardashian', 'kyliejenner', 'theweeknd', 'drake',
  'tomcruise', 'bradpitt', 'leonardodicaprio', 'dwaynejohnson', 'therock',
];

// Famous Indian figures (actors, cricketers, public figures) — India-focused app.
const FAMOUS_INDIA = [
  'shahrukhkhan', 'salmankhan', 'aamirkhan', 'amitabhbachchan', 'akshaykumar',
  'hrithikroshan', 'ranveer singh', 'ranveersingh', 'ranbirkapoor', 'ajaydevgn',
  'deepikapadukone', 'priyankachopra', 'aliabhatt', 'katrinakaif', 'kareenakapoor',
  'anushkasharma', 'kajol', 'madhuridixit', 'allu arjun', 'alluarjun', 'prabhas',
  'ramcharan', 'jrntr', 'ntr', 'maheshbabu', 'vijay', 'thalapathyvijay', 'ajith',
  'rajinikanth', 'kamalhaasan', 'yash', 'dhanush', 'suriya',
  'viratkohli', 'sachintendulkar', 'msdhoni', 'dhoni', 'rohitsharma',
  'narendramodi', 'rahulgandhi', 'ratantata', 'mukeshambani',
];

const ALL = [...SYSTEM, ...BRANDS, ...FAMOUS_GLOBAL, ...FAMOUS_INDIA];

// Canonicalize at load so matching is robust to spacing/case/leet.
// (Lazy require to avoid a circular dependency with utils/username.js.)
function buildCanonicalSet() {
  const { canonicalUsername } = require('../utils/username');
  return new Set(ALL.map((n) => canonicalUsername(n)).filter(Boolean));
}

const RESERVED_CANONICAL = buildCanonicalSet();

module.exports = { RESERVED_CANONICAL, RESERVED_RAW: ALL };
