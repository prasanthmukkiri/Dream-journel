// Google Play server-to-server purchase verification (Android Publisher API).
// The client's "purchase succeeded" claim is NEVER trusted — we re-check the
// token against Google. Requires a Play service account; until that's set up,
// the real path throws PLAY_NOT_CONFIGURED.
//
// DEV path: only when COINS_DEV_PURCHASES=true AND NODE_ENV !== 'production'.
// It skips the Google call but STILL records the receipt (UNIQUE token = replay
// protection) and runs the full ledger flow — so it's safe to test with and
// impossible to enable in production.
const { GoogleAuth } = require('google-auth-library');
const logger = require('../config/logger');

const PACKAGE = process.env.GOOGLE_PLAY_PACKAGE_NAME || 'app.echodream';
const DEV_PURCHASES = process.env.COINS_DEV_PURCHASES === 'true' && process.env.NODE_ENV !== 'production';

function serviceAccount() {
  const raw = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { logger.error('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON is not valid JSON'); return null; }
}

let _auth;
function authClient() {
  if (_auth !== undefined) return _auth;
  const creds = serviceAccount();
  _auth = creds ? new GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/androidpublisher'] }) : null;
  return _auth;
}

const playConfigured = () => !!authClient();

// Verify a product purchase token with Google. Returns { valid, orderId, raw }.
async function verifyAndroidPurchase({ productId, token }) {
  const auth = authClient();
  if (!auth) { const e = new Error('Google Play verification not configured'); e.code = 'PLAY_NOT_CONFIGURED'; throw e; }
  const client = await auth.getClient();
  const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}` +
              `/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}`;
  const res = await client.request({ url });
  const data = res.data || {};
  // purchaseState: 0 = Purchased, 1 = Canceled, 2 = Pending
  return { valid: data.purchaseState === 0, orderId: data.orderId || null, raw: data };
}

// Consume the token so it can never be credited again (defence-in-depth on top of our UNIQUE token).
async function consumeAndroid({ productId, token }) {
  const auth = authClient();
  if (!auth) return;
  try {
    const client = await auth.getClient();
    const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}` +
                `/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}:consume`;
    await client.request({ url, method: 'POST' });
  } catch (e) { logger.error('Play consume failed', { error: e.message }); }
}

module.exports = { verifyAndroidPurchase, consumeAndroid, playConfigured, DEV_PURCHASES };
