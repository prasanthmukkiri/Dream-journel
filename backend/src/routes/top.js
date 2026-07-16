// ── Bi-monthly "Top Dreams" — read API ───────────────────────────────────────
// Serves the curated Top-5 snapshots computed by topDreamsScheduler. Ranking
// and AI never run here; these are cheap reads of the snapshot tables.
const express = require('express');
const router = express.Router();
const { param, validationResult } = require('express-validator');
const { authenticateToken } = require('../middleware/auth');
const { getFeaturedTop, getPeriodTop, listPeriods } = require('../services/topDreamsService');

router.use(authenticateToken);

// GET /api/top — the featured Top 5 (current window, or latest non-empty one).
router.get('/', async (req, res, next) => {
  try {
    const data = await getFeaturedTop(req.user.id);
    // No snapshot anywhere yet → empty-but-valid payload.
    res.json(data || { period: null, editorial: null, entries: [] });
  } catch (err) { next(err); }
});

// GET /api/top/periods — every period (newest first) for the archive screen.
router.get('/periods', async (req, res, next) => {
  try {
    res.json({ periods: await listPeriods() });
  } catch (err) { next(err); }
});

// GET /api/top/:periodKey — a specific (usually archived) period, same shape as /.
router.get('/:periodKey', param('periodKey').matches(/^\d{4}-\d{2}$/), async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'Invalid period' });
  try {
    const data = await getPeriodTop(req.params.periodKey, req.user.id);
    if (!data) return res.status(404).json({ error: 'Period not found' });
    res.json(data);
  } catch (err) { next(err); }
});

module.exports = router;
