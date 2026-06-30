// ─────────────────────────────────────────────────────────────────────────
//  Lightweight haptics via React Native's built-in Vibration API.
//  No native module / rebuild required. Silently no-ops where unsupported
//  (e.g. emulators without a vibrator, or missing VIBRATE permission).
// ─────────────────────────────────────────────────────────────────────────
import { Vibration } from 'react-native';

const buzz = (pattern) => {
  try { Vibration.vibrate(pattern); } catch (_) { /* no-op */ }
};

export const haptics = {
  select:  () => buzz(6),       // tab / chip selection
  light:   () => buzz(8),       // generic tap
  medium:  () => buzz(14),      // primary action
  heavy:   () => buzz(22),      // start recording / important
  success: () => buzz([0, 12, 55, 18]),
  warning: () => buzz([0, 18, 40, 18]),
  error:   () => buzz([0, 28, 50, 28]),
};

export default haptics;
