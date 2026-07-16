// Real-time layer for the web — same Socket.IO server the mobile app uses.
// Authenticates with the stored JWT and relays DM / presence / notification
// events. REST stays the source of truth; sockets just push live updates.
import { io } from 'socket.io-client';
import { API_BASE_URL, getToken } from './api';

let socket = null;

export function getSocket() {
  const token = getToken();
  if (!token) return null;
  if (socket) {
    // Keep the auth token fresh across logins.
    socket.auth = { token };
    if (!socket.connected && !socket.connecting) socket.connect();
    return socket;
  }
  socket = io(API_BASE_URL, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
  });
  return socket;
}

export function disconnectSocket() {
  if (socket) { socket.disconnect(); socket = null; }
}

// Subscribe to an event; returns an unsubscribe fn.
export function onSocket(event, handler) {
  const s = getSocket();
  if (!s) return () => {};
  s.on(event, handler);
  return () => s.off(event, handler);
}

export function emitSocket(event, payload, ack) {
  const s = getSocket();
  if (s) s.emit(event, payload, ack);
}
