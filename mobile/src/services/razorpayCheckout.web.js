// Web Razorpay Checkout: loads the hosted script and opens the payment modal,
// resolving with { razorpay_payment_id, razorpay_order_id, razorpay_signature }
// which the backend then verifies before crediting coins.
let scriptPromise = null;
function loadRazorpay() {
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined') return reject(new Error('No window'));
    if (window.Razorpay) return resolve(window.Razorpay);
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.async = true;
    s.onload = () => resolve(window.Razorpay);
    s.onerror = () => reject(new Error('Could not load the payment window'));
    document.head.appendChild(s);
  });
  return scriptPromise;
}

export const isWebPay = true;

export async function openRazorpayCheckout({ keyId, orderId, amount, currency, name, description, prefill }) {
  const Razorpay = await loadRazorpay();
  return new Promise((resolve, reject) => {
    const rzp = new Razorpay({
      key: keyId,
      order_id: orderId,
      amount,
      currency,
      name: name || 'Hallune',
      description: description || 'Coins',
      prefill: prefill || {},
      theme: { color: '#7c3aed' },
      handler: (resp) => resolve(resp),
      modal: { ondismiss: () => reject(Object.assign(new Error('Payment cancelled'), { code: 'E_USER_CANCELLED' })) },
    });
    rzp.on('payment.failed', (resp) => reject(new Error(resp?.error?.description || 'Payment failed')));
    rzp.open();
  });
}
