// ─────────────────────────────────────────────────────────────────────────
//  Real-time client (Socket.IO). Pure JS — works in the current build with no
//  native rebuild. Connects with the same access token used for REST.
// ─────────────────────────────────────────────────────────────────────────
import { io } from 'socket.io-client';
import { API_BASE_URL } from './api';
import { getToken } from '../utils/tokenStore';

let socket = null;

export async function connectSocket() {
  try {
    if (socket && socket.connected) return socket;
    const token = await getToken();
    if (!token) return null;
    if (socket) { try { socket.disconnect(); } catch (_) {} socket = null; }
    socket = io(API_BASE_URL, {
      auth: { token },
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
      timeout: 8000,
    });
    return socket;
  } catch (_) { return null; }
}

export function getSocket() { return socket; }

export function disconnectSocket() {
  if (socket) { try { socket.disconnect(); } catch (_) {} socket = null; }
}

// Convenience: subscribe to an event, returns an unsubscribe fn (safe if no socket)
export function onSocket(event, handler) {
  if (!socket) return () => {};
  socket.on(event, handler);
  return () => { try { socket.off(event, handler); } catch (_) {} };
}

export function emitSocket(event, payload, ack) {
  if (socket && socket.connected) socket.emit(event, payload, ack);
}
