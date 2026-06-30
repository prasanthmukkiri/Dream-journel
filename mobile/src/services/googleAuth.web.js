// Web Google Sign-In via Google Identity Services (GIS).
//
// The native SDK has no web build, so on the website we load Google's GIS
// script and use the ID-token (One Tap) flow. GIS returns a `credential` that
// is a Google ID token (JWT) whose audience is this same client_id — exactly
// what the backend's /api/auth/google verifies. So web users authenticate
// against the SAME backend as the app.
//
// SETUP (one-time, in Google Cloud Console → Credentials → the OAuth "Web
// client"): add the site's origin to **Authorized JavaScript origins** —
// `http://localhost:8081` for dev, and your real domain for production.
// Without this, Google blocks the popup.

// Public OAuth web client id (same one the app uses as webClientId — not secret).
const CLIENT_ID = '787160850952-k8uqsojh37pf6n0cjcu3skorf7b7t1lj.apps.googleusercontent.com';

let gisPromise = null;
function loadGis() {
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined') return reject(new Error('No window'));
    if (window.google && window.google.accounts && window.google.accounts.id) return resolve(window.google);
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.defer = true;
    s.onload = () => resolve(window.google);
    s.onerror = () => reject(new Error('Could not load Google sign-in'));
    document.head.appendChild(s);
  });
  return gisPromise;
}

export const statusCodes = {};
export const isGoogleAvailable = true;

export const GoogleSignin = {
  configure() {}, // configured per-call below
  async hasPlayServices() { return true; },

  // Resolves { data: { idToken } } — matches the shape the screens read.
  signIn() {
    return new Promise((resolve, reject) => {
      loadGis()
        .then((google) => {
          google.accounts.id.initialize({
            client_id: CLIENT_ID,
            auto_select: false,
            cancel_on_tap_outside: true,
            callback: (resp) => {
              if (resp && resp.credential) resolve({ data: { idToken: resp.credential } });
              else reject(new Error('Google sign-in was cancelled'));
            },
          });
          google.accounts.id.prompt((n) => {
            // One Tap couldn't be shown (opted out, blocked cookies, cooldown…).
            const blocked =
              (n.isNotDisplayed && n.isNotDisplayed()) ||
              (n.isSkippedMoment && n.isSkippedMoment());
            if (blocked) {
              reject(new Error('Google sign-in is unavailable here — use email & password, or allow third-party cookies.'));
            }
          });
        })
        .catch(reject);
    });
  },

  async signOut() {
    try { window.google && window.google.accounts && window.google.accounts.id.disableAutoSelect(); } catch (_) {}
  },
};
