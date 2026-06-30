// ─────────────────────────────────────────────────────────────────────────
//  Safe location helper.
//  Returns { lat, lng } or null. NEVER throws and never trips the dev redbox,
//  even when the expo-location native module isn't in the current build yet
//  (it only ships after the next `eas build`). We probe for the native module
//  with requireOptionalNativeModule (which returns null instead of throwing)
//  and only import expo-location if it's actually linked.
// ─────────────────────────────────────────────────────────────────────────
export async function getLocation() {
  try {
    const core = require('expo-modules-core');
    const hasNative = core.requireOptionalNativeModule
      ? core.requireOptionalNativeModule('ExpoLocation')
      : null;
    if (!hasNative) return null; // not linked in this build → skip silently

    const Location = require('expo-location');
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return null;
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch (_) {
    return null;
  }
}
