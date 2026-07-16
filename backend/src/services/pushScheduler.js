// Daily push-campaign scheduler. Runs every minute (IST) and, at the configured
// time, sends one rotating campaign to opted-in users — exactly once per day.
const cron = require('node-cron');
const pool = require('../config/database');
const { sendToTokens } = require('./pushService');
const { runLocked } = require('../utils/jobLock');
const logger = require('../config/logger');

function istNow() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
}
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Send one campaign to all opted-in users; logs a run row + updates counters.
async function sendCampaign(campaign, trigger = 'manual', sentBy = null) {
  const rows = (await pool.query(
    "SELECT expo_push_token FROM users WHERE push_enabled = true AND expo_push_token IS NOT NULL"
  )).rows;
  const tokens = rows.map((r) => r.expo_push_token);
  const res = await sendToTokens(tokens, { title: campaign.title, body: campaign.body, data: { deepLink: campaign.deep_link || '' } });
  const success = res.sent || 0;
  await pool.query('UPDATE push_campaigns SET send_count = send_count + 1, last_sent_at = NOW() WHERE id = $1', [campaign.id]).catch(() => {});
  await pool.query(
    'INSERT INTO push_runs (campaign_id, title, body, recipients, success, trigger, sent_by) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [campaign.id, campaign.title, campaign.body, tokens.length, success, trigger, sentBy]
  ).catch(() => {});
  return { recipients: tokens.length, success };
}

async function runDailyIfDue() {
  const cfg = (await pool.query('SELECT * FROM push_config WHERE id = 1')).rows[0];
  if (!cfg || !cfg.enabled) return;

  const now = istNow();
  if (now.getHours() !== cfg.hour || now.getMinutes() !== cfg.minute) return;
  const today = ymd(now);
  if (cfg.last_run_date && ymd(new Date(cfg.last_run_date)) === today) return; // already sent today

  // last_run_date above is a cheap filter, not a guard — every replica reads it
  // in the same tick and all see "not sent yet". The claim is what makes the
  // send exactly-once, so users never get the campaign twice.
  await runLocked('push-daily', today, async () => {
    const camps = (await pool.query('SELECT * FROM push_campaigns WHERE active = true ORDER BY sort_order ASC, created_at ASC')).rows;
    if (!camps.length) return;

    const idx = cfg.rotation === 'random' ? Math.floor(Math.random() * camps.length) : (cfg.last_index + 1) % camps.length;
    const r = await sendCampaign(camps[idx], 'scheduled', 'scheduler');
    await pool.query('UPDATE push_config SET last_index = $1, last_run_date = $2 WHERE id = 1', [idx, today]);
    logger.info('Scheduled campaign sent', { title: camps[idx].title, ...r });
  });
}

function startScheduler() {
  cron.schedule('* * * * *', () => { runDailyIfDue().catch((e) => logger.warn('push scheduler tick failed', { error: e.message })); });
  logger.info('Push campaign scheduler started (checks every minute, IST)');
}

module.exports = { startScheduler, sendCampaign };
