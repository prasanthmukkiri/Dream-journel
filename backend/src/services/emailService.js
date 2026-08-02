// ─────────────────────────────────────────────────────────────────────────
//  Transactional email — provider-agnostic, no SDK dependency (Node 18+
//  global fetch). Pick whichever provider you can sign up for; the sender
//  auto-detects based on which API key is present:
//
//    RESEND_API_KEY    → Resend   (recommended; resend.com)
//    BREVO_API_KEY     → Brevo    (brevo.com, formerly Sendinblue)
//    SENDGRID_API_KEY  → SendGrid (sendgrid.com)
//
//  EMAIL_FROM (a verified sender address) is required for all of them.
//  If no key is set the sender is a no-op → dev keeps using the devOtp path
//  and nothing crashes.
// ─────────────────────────────────────────────────────────────────────────
const logger = require('../config/logger');

const FROM = process.env.EMAIL_FROM;                 // e.g. "no-reply@yourdomain.com"
const FROM_NAME = process.env.EMAIL_FROM_NAME || 'Hallune';

function provider() {
  if (process.env.RESEND_API_KEY) return 'resend';
  if (process.env.BREVO_API_KEY) return 'brevo';
  if (process.env.SENDGRID_API_KEY) return 'sendgrid';
  return null;
}

const isConfigured = () => Boolean(provider() && FROM);

function otpEmailHtml(otp, purpose) {
  const heading = purpose === 'reset' ? 'Reset your password' : 'Verify your email';
  const intro = purpose === 'reset'
    ? 'Use this code to reset your Hallune password.'
    : 'Use this code to verify your email and finish creating your Hallune account.';
  return `<!doctype html><html><body style="margin:0;background:#0a0712;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <div style="max-width:440px;margin:0 auto;padding:40px 24px;">
    <div style="text-align:center;font-size:22px;font-weight:800;color:#c4b5fd;letter-spacing:2px;margin-bottom:28px;">Hallune</div>
    <div style="background:#140c28;border:1px solid rgba(139,92,246,0.25);border-radius:20px;padding:32px 28px;">
      <h1 style="margin:0 0 10px;font-size:20px;color:#ffffff;">${heading}</h1>
      <p style="margin:0 0 24px;font-size:14px;line-height:21px;color:#a9a4c0;">${intro}</p>
      <div style="text-align:center;background:rgba(124,58,237,0.15);border:1px solid rgba(139,92,246,0.35);border-radius:14px;padding:18px;margin-bottom:24px;">
        <span style="font-size:34px;font-weight:800;letter-spacing:10px;color:#ffffff;">${otp}</span>
      </div>
      <p style="margin:0;font-size:12px;line-height:18px;color:#6f6a87;">This code expires in 10 minutes. If you didn't request it, you can safely ignore this email.</p>
    </div>
    <p style="text-align:center;font-size:11px;color:#4a4660;margin-top:24px;">Sent by Hallune · Please don't reply to this message.</p>
  </div></body></html>`;
}

// ── Per-provider request builders ──────────────────────────────────────────
function buildRequest(prov, { to, subject, html, text }) {
  switch (prov) {
    case 'resend':
      return {
        url: 'https://api.resend.com/emails',
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: { from: `${FROM_NAME} <${FROM}>`, to: [to], subject, html, text },
      };
    case 'brevo':
      return {
        url: 'https://api.brevo.com/v3/smtp/email',
        headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
        body: { sender: { email: FROM, name: FROM_NAME }, to: [{ email: to }], subject, htmlContent: html, textContent: text },
      };
    case 'sendgrid':
      return {
        url: 'https://api.sendgrid.com/v3/mail/send',
        headers: { Authorization: `Bearer ${process.env.SENDGRID_API_KEY}`, 'Content-Type': 'application/json' },
        body: {
          personalizations: [{ to: [{ email: to }] }],
          from: { email: FROM, name: FROM_NAME },
          subject,
          content: [{ type: 'text/plain', value: text }, { type: 'text/html', value: html }],
        },
      };
    default:
      return null;
  }
}

/**
 * Send a one-time code by email.
 * @param {string} to       recipient address
 * @param {string} otp      6-digit code
 * @param {'verify'|'reset'} purpose
 * @returns {Promise<{sent:boolean, configured:boolean, provider?:string, reason?:string}>}
 */
/** Generic sender — used for OTPs and any transactional email (e.g. support alerts). */
async function sendMail(to, subject, html, text) {
  const prov = provider();
  if (!prov || !FROM) {
    logger.warn('Email not configured (no provider API key / EMAIL_FROM); skipping send');
    return { sent: false, configured: false };
  }
  const req = buildRequest(prov, { to, subject, html, text });
  try {
    const r = await fetch(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify(req.body) });
    if (!r.ok) {
      const detail = await r.text().catch(() => '');
      logger.error('Email send failed', { provider: prov, status: r.status, detail: detail.slice(0, 300) });
      return { sent: false, configured: true, provider: prov, reason: `provider ${r.status}` };
    }
    return { sent: true, configured: true, provider: prov };
  } catch (err) {
    logger.error('Email send threw', { provider: prov, error: err.message });
    return { sent: false, configured: true, provider: prov, reason: err.message };
  }
}

/**
 * Send a one-time code by email.
 * @returns {Promise<{sent:boolean, configured:boolean, provider?:string, reason?:string}>}
 */
async function sendOTPEmail(to, otp, purpose = 'verify') {
  const subject = purpose === 'reset' ? 'Your Hallune password reset code' : 'Your Hallune verification code';
  return sendMail(to, subject, otpEmailHtml(otp, purpose), `Your Hallune code is ${otp}. It expires in 10 minutes.`);
}

module.exports = { sendOTPEmail, sendMail, isConfigured, provider };
