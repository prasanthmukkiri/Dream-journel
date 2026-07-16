require('dotenv').config();
const { Sentry, sentryEnabled } = require('./config/sentry'); // init early (after env)
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const logger = require('./config/logger');
const { globalLimiter } = require('./middleware/rateLimiter');
const errorHandler = require('./middleware/errorHandler');

const authRoutes = require('./routes/auth');
const dreamRoutes = require('./routes/dreams');
const userRoutes = require('./routes/users');
const legalRoutes = require('./routes/legal');
const messageRoutes = require('./routes/messages');
const notificationRoutes = require('./routes/notifications');
const connectionRoutes = require('./routes/connections');
const adminRoutes = require('./routes/admin');
const appRoutes = require('./routes/app');
const postRoutes = require('./routes/posts');
const coinRoutes = require('./routes/coins');
const { maintenanceGate } = require('./middleware/maintenance');

const app = express();

app.set('trust proxy', 1);

// Security Layer 1: Helmet
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'https://res.cloudinary.com'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        mediaSrc: ["'self'", 'https://res.cloudinary.com'],
        frameSrc: ["'none'"],
      },
    },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
    referrerPolicy: { policy: 'no-referrer' },
    permittedCrossDomainPolicies: false,
    noSniff: true,
    xssFilter: true,
    frameguard: { action: 'deny' },
  })
);

// Security Layer 2: CORS
const allowedOrigins = [
  process.env.FRONTEND_URL,
  'https://echo-dream.app',
  ...(process.env.NODE_ENV === 'development'
    ? ['http://localhost:8081', 'exp://localhost:8081', 'http://localhost:8082', 'exp://localhost:8082',
       'http://localhost:5173', 'http://127.0.0.1:5173', 'http://172.20.10.2:5173'] // ECHO web (Vite)
    : []),
].filter(Boolean);

// In development, also allow any localhost / private-LAN origin (any port) so the
// web app works from the PC *and* from a phone's browser on the same Wi-Fi.
const isDev = process.env.NODE_ENV === 'development';
const devOriginAllowed = (origin) => {
  try {
    const { hostname } = new URL(origin);
    return hostname === 'localhost' || hostname === '127.0.0.1'
      || /^10\./.test(hostname) || /^192\.168\./.test(hostname)
      || /^172\.(1[6-9]|2\d|3[01])\./.test(hostname);
  } catch { return false; }
};

const corsOrigin = (origin, callback) => {
  if (!origin || allowedOrigins.includes(origin) || (isDev && devOriginAllowed(origin))) {
    callback(null, true);
  } else {
    callback(new Error('Not allowed by CORS'));
  }
};

app.use(
  cors({
    origin: corsOrigin,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  })
);

// Security Layer 3: Global Rate Limiter
app.use(globalLimiter);

// Body parsing (10MB limit for audio uploads)
app.use(express.json({ limit: '12mb' }));
app.use(express.urlencoded({ extended: true, limit: '12mb' }));
app.use(cookieParser());

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Admin + auth are never gated by maintenance mode (staff must be able to log
// in and toggle it back; users must be able to authenticate).
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/legal', legalRoutes);

// User-facing content routes — blocked while in maintenance / app-off.
app.use('/api/dreams', maintenanceGate, dreamRoutes);
app.use('/api/posts', maintenanceGate, postRoutes);
app.use('/api/users', maintenanceGate, userRoutes);
app.use('/api/messages', maintenanceGate, messageRoutes);
app.use('/api/notifications', maintenanceGate, notificationRoutes);
app.use('/api/connections', maintenanceGate, connectionRoutes);
app.use('/api/app', maintenanceGate, appRoutes);
app.use('/api/coins', maintenanceGate, coinRoutes);
app.use('/api/top', maintenanceGate, require('./routes/top'));

// 404
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler (must be last)
if (sentryEnabled) Sentry.setupExpressErrorHandler(app); // captures route errors, then falls through
app.use(errorHandler);

const PORT = process.env.PORT || 5000;
const http = require('http');
const { initSocket } = require('./socket');
const server = http.createServer(app);
initSocket(server); // real-time layer (chat, typing, presence)
server.listen(PORT, '0.0.0.0', () => {
  logger.info(`ECHO server running on port ${PORT}`, { env: process.env.NODE_ENV });

  // Daily push-campaign scheduler (super-admin controlled, IST).
  try { require('./services/pushScheduler').startScheduler(); } catch (e) { logger.warn('scheduler start failed', { error: e.message }); }

  // Bi-monthly Top-Dreams snapshot scheduler (seeds current period on boot).
  try { require('./services/topDreamsScheduler').startScheduler(); } catch (e) { logger.warn('top-dreams scheduler start failed', { error: e.message }); }

  // Warm up the DB connection immediately on start, then ping every 4 minutes
  // to prevent Neon from going to sleep between requests.
  const pool = require('./config/database');
  const warmUp = () => pool.query('SELECT 1').catch(() => {});
  warmUp();
  setInterval(warmUp, 4 * 60 * 1000);
});

module.exports = app;
