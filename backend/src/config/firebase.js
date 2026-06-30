// Firebase Admin — lets the backend send push directly to FCM (no Expo account).
// Provide the service-account key ONE of these ways (never commit it):
//   • local dev: drop the JSON at  backend/firebase-service-account.json  (auto-detected)
//   • or set FIREBASE_SERVICE_ACCOUNT_FILE=/path/to/key.json
//   • prod (Railway): set FIREBASE_SERVICE_ACCOUNT_B64 = base64 of the JSON (single line)
// No key configured = push is a safe no-op (fcmReady = false).
const { initializeApp, cert } = require('firebase-admin/app');
const { getMessaging } = require('firebase-admin/messaging');
const fs = require('fs');
const path = require('path');
const logger = require('./logger');

function loadCreds() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_B64) {
    try { return JSON.parse(Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_B64, 'base64').toString('utf8')); }
    catch (e) { logger.error('FIREBASE_SERVICE_ACCOUNT_B64 is not valid base64 JSON', { error: e.message }); }
  }
  const p = process.env.FIREBASE_SERVICE_ACCOUNT_FILE || path.join(__dirname, '../../firebase-service-account.json');
  if (fs.existsSync(p)) {
    try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
    catch (e) { logger.error('firebase service-account file is not valid JSON', { error: e.message, path: p }); }
  }
  return null;
}

let fcmReady = false;
const creds = loadCreds();
if (creds) {
  try {
    initializeApp({ credential: cert(creds) });
    fcmReady = true;
    logger.info('Firebase Admin (FCM push) initialized', { project: creds.project_id });
  } catch (e) { logger.error('Firebase Admin init failed', { error: e.message }); }
}

module.exports = { getMessaging, fcmReady };
