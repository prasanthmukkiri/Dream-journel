// Razorpay integration for web coin purchases. Server is the source of truth:
// we create the order, then verify the payment signature before crediting coins.
// Configured via env: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET (+ optional
// RAZORPAY_WEBHOOK_SECRET). The key_id is public; the secret is NEVER sent to a client.
const crypto = require('crypto');
const Razorpay = require('razorpay');

const keyId = () => process.env.RAZORPAY_KEY_ID;
const keySecret = () => process.env.RAZORPAY_KEY_SECRET;
const razorpayConfigured = () => !!(keyId() && keySecret());

let _client = null;
const client = () => {
  if (!razorpayConfigured()) return null;
  if (!_client) _client = new Razorpay({ key_id: keyId(), key_secret: keySecret() });
  return _client;
};

// amount is in the smallest currency unit (paise for INR).
const createOrder = async ({ amount, currency = 'INR', receipt, notes }) => {
  const rp = client();
  if (!rp) { const e = new Error('RAZORPAY_NOT_CONFIGURED'); e.code = 'RAZORPAY_NOT_CONFIGURED'; throw e; }
  return rp.orders.create({ amount, currency, receipt, notes, payment_capture: 1 });
};

// Fetch a payment to confirm it really captured (defense-in-depth on top of the
// signature). Returns the payment object, or null if Razorpay isn't configured.
const fetchPayment = async (paymentId) => {
  const rp = client();
  if (!rp) return null;
  return rp.payments.fetch(paymentId);
};

const safeEqualHex = (a, b) => {
  const ba = Buffer.from(String(a), 'utf8');
  const bb = Buffer.from(String(b), 'utf8');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};

// Checkout callback signature: HMAC_SHA256(`${order_id}|${payment_id}`, key_secret).
const verifyPaymentSignature = ({ orderId, paymentId, signature }) => {
  if (!orderId || !paymentId || !signature || !keySecret()) return false;
  const expected = crypto.createHmac('sha256', keySecret()).update(`${orderId}|${paymentId}`).digest('hex');
  return safeEqualHex(expected, signature);
};

// Webhook signature: HMAC_SHA256(rawBody, RAZORPAY_WEBHOOK_SECRET).
const verifyWebhookSignature = (rawBody, signature) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return safeEqualHex(expected, signature);
};

module.exports = { razorpayConfigured, keyId, createOrder, fetchPayment, verifyPaymentSignature, verifyWebhookSignature };
