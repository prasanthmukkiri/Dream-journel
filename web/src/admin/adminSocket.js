// Real-time layer for the admin console. Same Socket.IO server as the app, but
// authenticated with the ADMIN token so the socket joins the "staff" room and
// receives staff events (e.g. new support requests). Separate from the consumer
// socket (lib/socket.js) which uses the user token.
import { io } from 'socket.io-client';
import { ADMIN_BASE_URL, getAdminToken } from './adminApi';

let socket = null;

export function getAdminSocket() {
  const token = getAdminToken();
  if (!token) return null;
  if (socket) {
    socket.auth = { token }; // keep the token fresh across re-logins
    if (!socket.connected && !socket.connecting) socket.connect();
    return socket;
  }
  socket = io(ADMIN_BASE_URL, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
  });
  return socket;
}

export function onAdminSocket(event, handler) {
  const s = getAdminSocket();
  if (!s) return () => {};
  s.on(event, handler);
  return () => s.off(event, handler);
}

export function disconnectAdminSocket() {
  if (socket) { socket.disconnect(); socket = null; }
}
