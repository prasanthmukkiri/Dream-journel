// Cached accessor for the singleton app_settings row (30s TTL) so the
// maintenance gate and AI-limit checks don't hit the DB on every request.
const isDevDB = !process.env.DATABASE_URL || process.env.DATABASE_URL.includes('[password]') || process.env.DATABASE_URL.includes('[project]');
const pool = isDevDB ? require('../config/devDatabase') : require('../config/database');

let cache = null;
let cachedAt = 0;
const TTL_MS = 30 * 1000;

const DEFAULTS = {
  maintenance_mode: false,
  app_enabled: true,
  maintenance_message: 'Hallune is undergoing maintenance. Please check back soon.',
  default_ai_daily_limit: 50,
};

async function getSettings() {
  if (cache && Date.now() - cachedAt < TTL_MS) return cache;
  try {
    const { rows } = await pool.query('SELECT * FROM app_settings WHERE id = 1');
    cache = rows[0] || { ...DEFAULTS };
  } catch (_) {
    cache = { ...DEFAULTS }; // fail-open if the table isn't there yet
  }
  cachedAt = Date.now();
  return cache;
}

function invalidate() {
  cache = null;
  cachedAt = 0;
}

module.exports = { getSettings, invalidate, DEFAULTS };
