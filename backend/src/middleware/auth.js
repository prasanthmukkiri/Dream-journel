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

module.exports = { authenticateToken };
