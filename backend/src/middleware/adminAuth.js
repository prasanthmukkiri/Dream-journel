const jwt = require('jsonwebtoken');
const logger = require('../config/logger');
const isDevDB = !process.env.DATABASE_URL || process.env.DATABASE_URL.includes('[password]') || process.env.DATABASE_URL.includes('[project]');
const pool = isDevDB ? require('../config/devDatabase') : require('../config/database');

// Verifies an admin JWT (must carry isAdmin:true) and confirms the admin still
// exists and is active. Attaches req.admin = { id, username, role }.
const authenticateAdmin = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Access denied' });

  try {
    const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    if (!decoded.isAdmin || !decoded.adminId) {
      return res.status(403).json({ error: 'Admin access required' });
    }
    const { rows } = await pool.query(
      'SELECT id, username, email, role, is_active FROM admins WHERE id = $1',
      [decoded.adminId]
    );
    const admin = rows[0];
    if (!admin || !admin.is_active) return res.status(403).json({ error: 'Admin account inactive' });
    req.admin = { id: admin.id, username: admin.username, email: admin.email, role: admin.role };
    next();
  } catch (err) {
    logger.warn('Invalid admin JWT attempt', { ip: req.ip });
    return res.status(401).json({ error: 'Invalid token' });
  }
};

// Restrict a route to specific roles (e.g. requireRole('superadmin')).
const requireRole = (...roles) => (req, res, next) => {
  if (!req.admin || !roles.includes(req.admin.role)) {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }
  next();
};

module.exports = { authenticateAdmin, requireRole };
