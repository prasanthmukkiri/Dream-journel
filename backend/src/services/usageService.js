// ─────────────────────────────────────────────────────────────────────────
//  Service usage / quota monitor (super-admin "Services Health" page).
//
//  Pulls real "used vs limit" numbers from the providers that expose them:
//    • Cloudinary — official Usage API (credits/storage/bandwidth/transforms)
//    • Neon       — DB size via SQL + compute CU-hrs via the Neon Console API
//    • Upstash    — monthly command count via the Management API
//
//  Everything degrades gracefully: a missing key → { configured:false } with a
//  hint, a failed call → configured:true + a `detail` message, never a throw.
//  Results are cached in Redis (15 min) so opening the page doesn't hammer the
//  providers' own APIs (and trip THEIR rate limits).
// ─────────────────────────────────────────────────────────────────────────
const pool = require('../config/database');
const redis = require('../config/redis');
const cloudinary = require('../config/cloudinary');
const logger = require('../config/logger');

const CACHE_KEY = 'admin:services-usage';
const CACHE_TTL = 900; // 15 minutes

const round = (n, d = 2) => { const f = 10 ** d; return Math.round(Number(n) * f) / f; };
const pctOf = (used, limit) => (limit ? Math.min(100, round((Number(used) / Number(limit)) * 100, 1)) : null);

// ── Cloudinary ────────────────────────────────────────────────────────────
async function getCloudinaryUsage() {
  const base = { key: 'cloudinary', name: 'Cloudinary', group: 'Media' };
  if (!process.env.CLOUDINARY_API_KEY) {
    return { ...base, configured: false, detail: 'CLOUDINARY_API_KEY not set', metrics: [] };
  }
  try {
    const u = await cloudinary.api.usage();
    const metrics = [];
    // Free plan is credit-based: 1 credit ≈ 1GB storage OR 1GB bandwidth OR 1k transforms.
    if (u.credits && u.credits.limit) {
      metrics.push({ label: 'Credits', used: round(u.credits.usage, 2), limit: round(u.credits.limit, 2), unit: 'credits', pct: pctOf(u.credits.usage, u.credits.limit) });
    }
    if (u.storage) metrics.push({ label: 'Storage', used: round(Number(u.storage.usage) / 1e9, 2), limit: null, unit: 'GB', pct: null });
    if (u.bandwidth) metrics.push({ label: 'Bandwidth', used: round(Number(u.bandwidth.usage) / 1e9, 2), limit: null, unit: 'GB', pct: null });
    if (u.transformations) metrics.push({ label: 'Transforms', used: Number(u.transformations.usage) || 0, limit: null, unit: '', pct: null });
    return { ...base, configured: true, plan: u.plan || null, detail: null, metrics };
  } catch (e) {
    return { ...base, configured: true, detail: `Cloudinary API error: ${(e.message || '').slice(0, 80)}`, metrics: [] };
  }
}

// ── Neon (Postgres) ─────────────────────────────────────────────────────────
async function getNeonUsage() {
  const base = { key: 'neon', name: 'Neon Postgres', group: 'Database' };
  const metrics = [];
  let detail = null;
  const apiKey = process.env.NEON_API_KEY;
  const projectId = process.env.NEON_PROJECT_ID;
  const storageLimit = Number(process.env.NEON_STORAGE_LIMIT_GB || 0.5);
  const computeLimit = Number(process.env.NEON_COMPUTE_LIMIT_HRS || 100);

  // Preferred: the project endpoint returns the same storage + compute the Neon
  // dashboard shows for the current billing period (no date-range fiddliness).
  if (apiKey && projectId) {
    try {
      const r = await fetch(`https://console.neon.tech/api/v2/projects/${encodeURIComponent(projectId)}`,
        { headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' } });
      if (r.ok) {
        const p = (await r.json()).project || {};
        const gb = Number(p.synthetic_storage_size || 0) / 1e9;      // matches dashboard "Storage"
        const hrs = Number(p.compute_time_seconds || 0) / 3600;      // matches dashboard "Compute" (CU-hrs)
        metrics.push({ label: 'Storage', used: round(gb, 3), limit: storageLimit, unit: 'GB', pct: pctOf(gb, storageLimit) });
        metrics.push({ label: 'Compute', used: round(hrs, 2), limit: computeLimit, unit: 'CU-hrs', pct: pctOf(hrs, computeLimit) });
        return { ...base, configured: true, plan: null, detail: null, metrics };
      }
      detail = `Neon API ${r.status}`;
    } catch (e) {
      detail = 'Neon API unreachable';
    }
  }

  // Fallback (no API key, or the API call failed): storage via SQL, no compute.
  try {
    const { rows } = await pool.query('SELECT pg_database_size(current_database()) AS bytes');
    const gb = Number(rows[0].bytes) / 1e9;
    metrics.push({ label: 'Storage', used: round(gb, 3), limit: storageLimit, unit: 'GB', pct: pctOf(gb, storageLimit) });
  } catch (e) {
    if (!detail) detail = 'DB size query failed';
  }
  if ((!apiKey || !projectId) && !detail) {
    detail = 'Add NEON_API_KEY + NEON_PROJECT_ID to also show compute (CU-hrs)';
  }
  return { ...base, configured: metrics.length > 0, plan: null, detail, metrics };
}

// ── Upstash (Redis) ──────────────────────────────────────────────────────────
async function getUpstashUsage() {
  const base = { key: 'upstash', name: 'Upstash Redis', group: 'Cache' };
  const email = process.env.UPSTASH_EMAIL;
  const apiKey = process.env.UPSTASH_MGMT_API_KEY;
  const dbId = process.env.UPSTASH_REDIS_ID;
  if (!email || !apiKey || !dbId) {
    return { ...base, configured: false, detail: 'Add UPSTASH_EMAIL + UPSTASH_MGMT_API_KEY + UPSTASH_REDIS_ID', metrics: [] };
  }
  try {
    const auth = Buffer.from(`${email}:${apiKey}`).toString('base64');
    const r = await fetch(`https://api.upstash.com/v2/redis/stats/${encodeURIComponent(dbId)}`, {
      headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
    });
    if (!r.ok) return { ...base, configured: true, detail: `Upstash API ${r.status}`, metrics: [] };
    const j = await r.json();
    const metrics = [];
    const cmds = Number(j.total_monthly_requests || 0);
    const cmdLimit = Number(process.env.UPSTASH_MONTHLY_LIMIT || 500000);
    metrics.push({ label: 'Commands', used: cmds, limit: cmdLimit, unit: '/mo', pct: pctOf(cmds, cmdLimit) });
    if (j.total_monthly_storage != null) {
      const mb = Number(j.total_monthly_storage) / 1e6;
      const stLimit = Number(process.env.UPSTASH_STORAGE_LIMIT_MB || 256);
      metrics.push({ label: 'Storage', used: round(mb, 2), limit: stLimit, unit: 'MB', pct: pctOf(mb, stLimit) });
    }
    return { ...base, configured: true, detail: null, metrics };
  } catch (e) {
    return { ...base, configured: true, detail: 'Upstash API unreachable', metrics: [] };
  }
}

// ── Aggregate (cached) ───────────────────────────────────────────────────────
async function getServicesUsage({ fresh = false } = {}) {
  if (!fresh) {
    const cached = await redis.get(CACHE_KEY).catch(() => null);
    if (cached) return { ...cached, cached: true };
  }
  const [cloud, neon, upstash] = await Promise.all([
    getCloudinaryUsage().catch((e) => ({ key: 'cloudinary', name: 'Cloudinary', group: 'Media', configured: true, detail: 'error', metrics: [] })),
    getNeonUsage().catch((e) => ({ key: 'neon', name: 'Neon Postgres', group: 'Database', configured: true, detail: 'error', metrics: [] })),
    getUpstashUsage().catch((e) => ({ key: 'upstash', name: 'Upstash Redis', group: 'Cache', configured: true, detail: 'error', metrics: [] })),
  ]);
  const payload = { fetchedAt: new Date().toISOString(), services: [cloud, neon, upstash] };
  await redis.set(CACHE_KEY, payload, { ex: CACHE_TTL }).catch(() => {});
  return { ...payload, cached: false };
}

module.exports = { getServicesUsage };
