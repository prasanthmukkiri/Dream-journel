// Themed replacement for the OS Alert dialog, app-wide (native + web).
// Alert.alert is patched once at startup to drive the themed <AlertHost/> instead
// of the platform dialog (native) / the react-native-web no-op (web), so every
// existing call site — logout, delete, validation, errors — gets the same styled
// popup with no per-screen changes.
//
// The live host callback lives on a global read at call time (not captured in the
// patch closure) and the patch is applied once. This keeps it correct across
// Fast Refresh / module reloads, which otherwise leave a stale closure pointing at
// an old (null) host and silently fall back to the grey system dialog.
import { Platform } from 'react-native';

const HOST_KEY = '__echoAlertHost__';

// set by <AlertHost/> once it mounts (and cleared on unmount)
export const setAlertHost = (fn) => { globalThis[HOST_KEY] = fn || null; };

// Fallback for the brief window before <AlertHost/> mounts (effectively never,
// since alerts fire on user interaction). On web the real Alert.alert is a no-op,
// so we drive the browser dialogs; on native we keep the original OS dialog.
function webFallback(title, message, buttons) {
  const msg = [title, message].filter(Boolean).join('\n\n');
  const btns = buttons && buttons.length ? buttons : [{ text: 'OK' }];
  if (btns.length === 1) { try { window.alert(msg); } catch (_) {} btns[0].onPress && btns[0].onPress(); return; }
  const confirmBtn = btns.find((b) => b.style !== 'cancel') || btns[btns.length - 1];
  const cancelBtn = btns.find((b) => b.style === 'cancel');
  let ok = true; try { ok = window.confirm(msg); } catch (_) {}
  if (ok) confirmBtn && confirmBtn.onPress && confirmBtn.onPress();
  else cancelBtn && cancelBtn.onPress && cancelBtn.onPress();
}

export function installAlertBridge() {
  try {
    const RN = require('react-native');
    if (RN.Alert.alert && RN.Alert.alert.__echoPatched) return; // idempotent across reloads
    const nativeAlert = RN.Alert.alert;
    const patched = (title, message, buttons, options) => {
      const host = globalThis[HOST_KEY];
      if (host) { host({ title, message, buttons: buttons || [], options: options || {} }); return; }
      if (Platform.OS === 'web') webFallback(title, message, buttons);
      else nativeAlert(title, message, buttons, options); // host not mounted yet — use OS dialog
    };
    patched.__echoPatched = true;
    RN.Alert.alert = patched;
  } catch (_) {}
}
