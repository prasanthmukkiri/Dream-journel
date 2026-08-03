// Web-push client helpers. Registers the service worker (/sw.js), subscribes
// with the server's VAPID key, and syncs the subscription to the backend so it
// can deliver notifications to this browser.
//
// iOS caveat: Safari only exposes Push for sites installed to the Home Screen
// (iOS 16.4+). In a normal Safari tab `PushManager` is absent, so support() is
// false and we degrade gracefully with a helpful reason.
import { api } from './api';

export function pushSupported() {
  return typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window;
}

// iOS standalone (Home-Screen PWA) detection — where push CAN work on iPhone.
function isIosSafariTab() {
  const ua = navigator.userAgent || '';
  const iOS = /iP(hone|ad|od)/.test(ua);
  const standalone = window.navigator.standalone === true
    || window.matchMedia?.('(display-mode: standalone)').matches;
  return iOS && !standalone;
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

let swReg = null;
async function getRegistration() {
  if (swReg) return swReg;
  swReg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  return swReg;
}

async function subscribeAndSync() {
  const { key, enabled } = await api.pushVapid().catch(() => ({}));
  if (!enabled || !key) return { ok: false, reason: 'not-configured' };
  const reg = await getRegistration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key),
    });
  }
  await api.pushSubscribe(sub.toJSON());
  return { ok: true };
}

// Silent: refresh/ensure a subscription ONLY if permission is already granted.
// Called after login so returning users' endpoints stay registered — never prompts.
export async function ensureWebPush() {
  try {
    if (!pushSupported() || Notification.permission !== 'granted') return { ok: false };
    return await subscribeAndSync();
  } catch { return { ok: false }; }
}

// User-initiated (the Notifications toggle): request permission if needed, subscribe.
export async function enableWebPush() {
  if (!pushSupported()) {
    return { ok: false, reason: isIosSafariTab() ? 'ios-add-to-home' : 'unsupported' };
  }
  let perm = Notification.permission;
  if (perm === 'default') perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, reason: perm === 'denied' ? 'denied' : 'dismissed' };
  try {
    return await subscribeAndSync();
  } catch (e) {
    return { ok: false, reason: 'error', error: e?.message };
  }
}

// User-initiated: unsubscribe this browser and tell the backend to drop it.
export async function disableWebPush() {
  try {
    if (!pushSupported()) return { ok: true };
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && (await reg.pushManager.getSubscription());
    if (sub) {
      await api.pushUnsubscribe(sub.endpoint).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
    return { ok: true };
  } catch { return { ok: false }; }
}
