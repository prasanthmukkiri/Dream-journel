// Turns a Google Sign-In failure into something worth showing a person.
//
// DEVELOPER_ERROR is the one that matters: it means this build's signing
// certificate has no matching Android OAuth client, so Google sign-in cannot
// work for anyone running this build. Retrying never helps. Collapsing it into
// a generic "Google sign-in failed" is how that stays invisible — so it gets
// its own message, and anything unrecognised carries its code.
//
// statusCodes is passed in rather than imported: this file stays free of the
// native module so it can be used from any screen, on any platform.

// Returned when the person backed out themselves — show nothing at all.
export const CANCELLED = 'cancelled';

export function googleSignInError(e, statusCodes = {}) {
  const code = e?.code;

  if (code === statusCodes.SIGN_IN_CANCELLED || code === statusCodes.IN_PROGRESS) return CANCELLED;

  if (code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
    return 'Google Play Services isn’t available on this device. Please sign in with your email and password.';
  }

  // The signing certificate has no OAuth client registered for it.
  if (String(code) === 'DEVELOPER_ERROR' || String(code) === '10') {
    return 'Google sign-in isn’t set up for this version of the app. Please sign in with your email and password.';
  }

  if (e?.response?.status === 404) return 'No Hallune account found. Please create one first.';

  const fromServer = e?.response?.data?.error;
  if (fromServer) return fromServer;

  return `Google sign-in failed${code != null ? ` (${code})` : ''}. Please try your email and password.`;
}
