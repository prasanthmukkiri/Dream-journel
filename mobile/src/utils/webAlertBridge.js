// react-native-web ships Alert.alert as a no-op, so every confirmation/toast in
// the app silently does nothing on the website. We patch Alert.alert once (web
// only) to drive a themed modal (<AlertHost/>), so all existing call sites —
// logout, delete, validation, errors — work unchanged. Native is untouched.
import { Platform } from 'react-native';

let alertHost = null; // set by <AlertHost/> once it mounts
export const setAlertHost = (fn) => { alertHost = fn; };

// Used only in the brief window before <AlertHost/> mounts (effectively never,
// since alerts fire on user interaction). Keeps buttons working regardless.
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

export function installWebAlert() {
  if (Platform.OS !== 'web') return;
  try {
    const RN = require('react-native');
    RN.Alert.alert = (title, message, buttons, options) => {
      if (alertHost) alertHost({ title, message, buttons: buttons || [], options: options || {} });
      else webFallback(title, message, buttons);
    };
  } catch (_) {}
}
