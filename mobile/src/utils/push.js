// ─────────────────────────────────────────────────────────────────────────
//  Push registration. expo-notifications calls requireNativeModule() at import
//  time, which throws in a build that doesn't yet bundle the native module
//  (i.e. before the EAS rebuild). So we probe for the native module FIRST with
//  requireOptionalNativeModule and only `require('expo-notifications')` lazily
//  when it's present. Every call is otherwise a safe no-op.
// ─────────────────────────────────────────────────────────────────────────
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { registerPushToken } from '../services/api';
import { logError } from './logError';

const hasNativePush = () => !!requireOptionalNativeModule('ExpoPushTokenManager');

let handlerSet = false;
function ensureHandler(Notifications) {
  if (handlerSet) return;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    handlerSet = true;
  } catch (_) {}
}

export async function registerForPush() {
  if (!hasNativePush()) return null; // native module not in this build yet — no-op
  try {
    const Notifications = require('expo-notifications');
    const Device = require('expo-device');
    ensureHandler(Notifications);

    if (!Device.isDevice) return null; // emulators can't get a push token

    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== 'granted') {
      const req = await Notifications.requestPermissionsAsync();
      status = req.status;
    }
    if (status !== 'granted') return null;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Default',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#8b5cf6',
      });
    }

    // Native FCM device token — needs NO Expo account / projectId. The backend
    // delivers to it directly via firebase-admin (Path B).
    const tokenResp = await Notifications.getDevicePushTokenAsync();
    const token = tokenResp?.data;
    if (token) await registerPushToken(token);
    return token;
  } catch (e) {
    logError('push.register', e);
    return null;
  }
}

// The data payload of the notification that COLD-STARTED the app (tapped while
// the app was killed), or null. Lets us deep-link on launch, not only while
// the app is already running.
export async function getInitialNotificationData() {
  if (!hasNativePush()) return null;
  try {
    const Notifications = require('expo-notifications');
    const resp = await Notifications.getLastNotificationResponseAsync();
    return resp?.notification?.request?.content?.data || null;
  } catch (_) {
    return null;
  }
}

// Calls onTap(dataPayload) when the user taps a push. Returns an unsubscribe fn.
export function onNotificationTap(onTap) {
  if (!hasNativePush()) return () => {};
  try {
    const Notifications = require('expo-notifications');
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      onTap?.(resp?.notification?.request?.content?.data || {});
    });
    return () => { try { sub.remove(); } catch (_) {} };
  } catch (_) {
    return () => {};
  }
}
