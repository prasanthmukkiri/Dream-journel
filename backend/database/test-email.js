// Quick email-delivery check. Usage:
//   node database/test-email.js you@email.com
// Set the provider key + EMAIL_FROM in .env (or inline) first.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { sendOTPEmail, provider, isConfigured } = require('../src/services/emailService');

(async () => {
  const to = process.argv[2];
  if (!to) { console.error('Usage: node database/test-email.js you@email.com'); process.exit(1); }
  console.log('Provider detected:', provider() || '(none)');
  console.log('Configured:', isConfigured());
  if (!isConfigured()) { console.error('Set a provider API key + EMAIL_FROM first.'); process.exit(1); }
  const res = await sendOTPEmail(to, '123456', 'verify');
  console.log('Result:', JSON.stringify(res));
  process.exit(res.sent ? 0 : 1);
})();
