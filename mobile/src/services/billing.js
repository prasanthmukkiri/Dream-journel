// ── Client-side store billing (react-native-iap v12) ────────────────────────
// Drives the Google Play purchase UI and returns the purchase TOKEN, which the
// backend then verifies server-to-server. The client never decides coins.
//
// Graceful fallback: on the emulator / Expo Go / before the native rebuild, the
// IAP native module isn't present, so we return a `dev_` token. The backend only
// honors that when COINS_DEV_PURCHASES=true AND NODE_ENV!=='production' — so it
// keeps dev testing working and is inert in production.
import { Platform } from 'react-native';

let _iap;
function iap() {
  if (_iap !== undefined) return _iap;
  try { _iap = require('react-native-iap'); } catch (_) { _iap = null; }
  return _iap;
}

let connected = false;
async function ensureConnection() {
  const m = iap();
  if (!m) return false;
  if (connected) return true;
  try { await m.initConnection(); connected = true; return true; } catch (_) { return false; }
}

export function billingAvailable() { return !!iap(); }
const devToken = () => `dev_${Date.now()}_${Math.random().toString(36).slice(2)}`;

// Launch the store purchase for a product. Resolves { token, devFallback, purchase }.
export async function purchasePack(productId) {
  const m = iap();
  const ok = await ensureConnection();
  if (!m || !ok) return { token: devToken(), devFallback: true };

  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => { try { up && up.remove && up.remove(); } catch (_) {} try { ep && ep.remove && ep.remove(); } catch (_) {} };
    const up = m.purchaseUpdatedListener((purchase) => {
      if (settled) return; settled = true; cleanup();
      resolve({ token: purchase && (purchase.purchaseToken || purchase.transactionReceipt) || null, devFallback: false, purchase });
    });
    const ep = m.purchaseErrorListener((err) => {
      if (settled) return; settled = true; cleanup(); reject(err);
    });
    Promise.resolve()
      .then(() => m.requestPurchase(Platform.OS === 'ios' ? { sku: productId } : { skus: [productId] }))
      .catch((e) => { if (!settled) { settled = true; cleanup(); reject(e); } });
    setTimeout(() => { if (!settled) { settled = true; cleanup(); reject(new Error('Purchase timed out')); } }, 120000);
  });
}

// Consume the product on the store AFTER the server has credited it (so it can be bought again).
export async function finishPurchase(purchase) {
  const m = iap();
  if (!m || !purchase) return;
  try { await m.finishTransaction({ purchase, isConsumable: true }); } catch (_) {}
}
