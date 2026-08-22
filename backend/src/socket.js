// ─────────────────────────────────────────────────────────────────────────
//  Real-time layer (Socket.IO). Authenticates each socket with the same JWT
//  used for REST (user OR admin token), joins per-identity rooms, tracks
//  presence, and relays typing/read events. Routes call the emit* helpers to
//  push new messages instantly; REST stays the source of truth (DB writes).
// ─────────────────────────────────────────────────────────────────────────
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const logger = require('./config/logger');

let io = null;
const online = new Map(); // userId -> open socket count

// Fan events out across API instances. Without this, a user connected to
// instance A never receives events emitted from instance B — messages and
// notifications would silently arrive for only some users. Needs a real Redis
// connection (pub/sub); the Upstash REST client cannot do it. When REDIS_URL
// is unset we stay in single-instance mode, which is correct for one replica.
function attachClusterAdapter(server) {
  const url = process.env.REDIS_URL;
  if (!url) {
    logger.info('Socket.IO: single-instance mode (set REDIS_URL to run more than one API replica)');
    return;
  }
  try {
    const IORedis = require('ioredis');
    const { createAdapter } = require('@socket.io/redis-adapter');
    const opts = { maxRetriesPerRequest: null, lazyConnect: false };
    const pub = new IORedis(url, opts);
    const sub = pub.duplicate();
    // A Redis blip must never take the API process down.
    pub.on('error', (e) => logger.warn('Socket.IO Redis (pub) error', { error: e.message }));
    sub.on('error', (e) => logger.warn('Socket.IO Redis (sub) error', { error: e.message }));
    server.adapter(createAdapter(pub, sub));
    logger.info('Socket.IO: Redis adapter attached (multi-instance ready)');
  } catch (e) {
    logger.error('Socket.IO: Redis adapter failed to attach — staying single-instance', { error: e.message });
  }
}

function initSocket(server) {
  io = new Server(server, { cors: { origin: '*', methods: ['GET', 'POST'] } });
  attachClusterAdapter(io);

  // Handshake auth — accepts a user or admin access token.
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('no token'));
      const d = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
      if (d.isAdmin && d.adminId) {
        socket.isAdmin = true; socket.adminId = d.adminId; socket.role = d.role;
      } else {
        socket.userId = d.id || d.userId;
        if (!socket.userId) return next(new Error('bad token'));
      }
      next();
    } catch (_) { next(new Error('auth failed')); }
  });

  io.on('connection', (socket) => {
    if (socket.userId) { socket.join(`user:${socket.userId}`); markOnline(socket.userId, true); }
    if (socket.isAdmin) { socket.join(`admin:${socket.adminId}`); socket.join('staff'); }

    // User DM typing + read receipts (relayed, not persisted)
    socket.on('dm:typing', ({ to }) => {
      if (socket.userId && to) io.to(`user:${to}`).emit('dm:typing', { from: socket.userId });
    });
    socket.on('dm:read', ({ peer }) => {
      if (socket.userId && peer) io.to(`user:${peer}`).emit('dm:read', { by: socket.userId });
    });

    // Presence lookup (ack callback)
    socket.on('presence:get', ({ userId }, cb) => { if (typeof cb === 'function') cb({ online: isOnline(userId) }); });

    // Staff internal typing
    socket.on('internal:typing', ({ to }) => {
      if (socket.isAdmin && to) io.to(`admin:${to}`).emit('internal:typing', { from: socket.adminId });
    });

    socket.on('disconnect', () => { if (socket.userId) markOnline(socket.userId, false); });
  });

  logger.info('Socket.IO initialized');
  return io;
}

function markOnline(userId, up) {
  const n = online.get(userId) || 0;
  if (up) online.set(userId, n + 1);
  else { const m = n - 1; if (m <= 0) online.delete(userId); else online.set(userId, m); }
  const nowOnline = online.has(userId);
  // Only broadcast on the transitions that matter (first connect / last disconnect)
  if (io && ((up && n === 0) || (!up && !nowOnline))) {
    io.emit('presence', { userId, online: nowOnline });
  }
}

const isOnline = (userId) => online.has(userId);
const emitToUser = (userId, event, data) => { if (io && userId) io.to(`user:${userId}`).emit(event, data); };
const emitToAdmin = (adminId, event, data) => { if (io && adminId) io.to(`admin:${adminId}`).emit(event, data); };
const emitToStaff = (event, data) => { if (io) io.to('staff').emit(event, data); };
// Everyone connected, signed in or not — for public, non-personal events only.
const emitToAll = (event, data) => { if (io) io.emit(event, data); };

module.exports = { initSocket, isOnline, emitToUser, emitToAdmin, emitToStaff, emitToAll };
