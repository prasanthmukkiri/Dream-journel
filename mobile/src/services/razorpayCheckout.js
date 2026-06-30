// Native placeholder — coin purchases on Android use Google Play billing, not
// Razorpay. The real Razorpay flow lives in razorpayCheckout.web.js (web only).
export const isWebPay = false;
export async function openRazorpayCheckout() {
  throw new Error('Razorpay checkout is web-only');
}
