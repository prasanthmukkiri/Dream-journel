// Blocks user-facing content routes when maintenance mode is on or the app is
// switched off by an admin. Admin routes and auth are mounted separately and
// are not gated, so staff can still log in and toggle it back.
const { getSettings } = require('../services/appSettings');

const maintenanceGate = async (req, res, next) => {
  try {
    const s = await getSettings();
    if (s.maintenance_mode || s.app_enabled === false) {
      return res.status(503).json({
        error: s.maintenance_message || 'Hallune is temporarily unavailable.',
        maintenance: true,
      });
    }
  } catch (_) {
    // fail-open: never let a settings hiccup take the whole app down
  }
  next();
};

module.exports = { maintenanceGate };
