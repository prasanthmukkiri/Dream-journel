// ─────────────────────────────────────────────────────────────────────────
//  Real-time client (Socket.IO). Pure JS — works in the current build with no
//  native rebuild. Connects with the same access token used for REST.
//
//  Subscriptions are tracked in a registry so they (a) work even if a screen
//  subscribes BEFORE the socket has connected, and (b) survive a reconnect /
//  a fresh socket instance (e.g. after re-login). Previously onSocket() no-op'd
//  when the socket wasn't ready yet, so screens silently missed live events.
// ─────────────────────────────────────────────────────────────────────────
import { io } from 'socket.io-client';
import { API_BASE_URL } from './api';
import { getToken } from '../utils/tokenStore';
import { logError } from '../utils/logError';

let socket = null;
const handlers = new Map(); // event -> Set<handler>

function bindAll(s) {
  for (const [event, set] of handlers) {
    for (const h of set) { try { s.on(event, h); } catch (_) {} }
  }
}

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
    bindAll(socket); // (re)attach every registered handler to the new instance
    return socket;
  } catch (e) { logError('socket.connect', e); return null; }
}

export function getSocket() { return socket; }

export function disconnectSocket() {
  if (socket) { try { socket.disconnect(); } catch (_) {} socket = null; }
}

// Subscribe to an event; returns an unsubscribe fn. Safe to call before the
// socket exists — the handler is registered now and bound on (re)connect.
export function onSocket(event, handler) {
  let set = handlers.get(event);
  if (!set) { set = new Set(); handlers.set(event, set); }
  set.add(handler);
  if (socket) { try { socket.on(event, handler); } catch (_) {} }
  return () => {
    const s = handlers.get(event);
    if (s) { s.delete(handler); if (!s.size) handlers.delete(event); }
    if (socket) { try { socket.off(event, handler); } catch (_) {} }
  };
}

export function emitSocket(event, payload, ack) {
  if (socket && socket.connected) socket.emit(event, payload, ack);
}
