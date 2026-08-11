const jwt = require('jsonwebtoken');
const logger = require('../config/logger');

const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access denied' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    req.user = { id: decoded.id || decoded.userId, username: decoded.username, phone: decoded.phone };
    next();
  } catch (err) {
    logger.warn('Invalid JWT attempt', { ip: req.ip });
    return res.status(401).json({ error: 'Invalid token' });
  }
};

// Like authenticateToken, but never rejects. Sets req.user when a valid token is
// present; otherwise leaves it null and continues. For read endpoints that serve
// both signed-in users (personalised) and logged-out guests (public data only).
const optionalAuth = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) { req.user = null; return next(); }
  try {
    const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    req.user = { id: decoded.id || decoded.userId, username: decoded.username, phone: decoded.phone };
  } catch (err) {
    req.user = null; // a bad/expired token from a guest is simply ignored
  }
  next();
};

module.exports = { authenticateToken, optionalAuth };
