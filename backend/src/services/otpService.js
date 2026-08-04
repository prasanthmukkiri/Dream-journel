const logger = require('../config/logger');

const DEV_MODE = process.env.NODE_ENV === 'development';

// In-memory OTP store for dev mode (avoids Redis write permission requirement)
const devOtpStore = new Map();

const redis = DEV_MODE ? null : require('../config/redis');

const generateOTP = () => Math.floor(100000 + Math.random() * 900000).toString();

const storeOTP = async (phone, otp) => {
  if (DEV_MODE) {
    devOtpStore.set(`otp:${phone}`, { otp, expires: Date.now() + 600_000 });
    return;
  }
  await redis.set(`otp:${phone}`, otp, { ex: 600 });
};

const verifyOTP = async (phone, otp) => {
  if (DEV_MODE) {
    const entry = devOtpStore.get(`otp:${phone}`);
    if (!entry || entry.otp !== otp || Date.now() > entry.expires) return false;
    devOtpStore.delete(`otp:${phone}`);
    return true;
  }
  const stored = await redis.get(`otp:${phone}`);
  // The Upstash REST client auto-parses values as JSON, so an all-digit OTP
  // comes back as a number and would never strictly equal the string we were
  // given. Compare as strings.
  if (stored == null || String(stored) !== String(otp)) return false;
  await redis.del(`otp:${phone}`);
  return true;
};

// Mark an email as verified (set after a successful email-OTP check, consumed at register)
const markEmailVerified = async (email) => {
  const key = `verified:${email}`;
  if (DEV_MODE) { devOtpStore.set(key, { otp: '1', expires: Date.now() + 3600_000 }); return; }
  await redis.set(key, '1', { ex: 3600 });
};

const consumeEmailVerified = async (email) => {
  const key = `verified:${email}`;
  if (DEV_MODE) {
    const e = devOtpStore.get(key);
    if (!e || Date.now() > e.expires) return false;
    devOtpStore.delete(key);
    return true;
  }
  const v = await redis.get(key);
  if (!v) return false;
  await redis.del(key);
  return true;
};

// Peek at the verified flag WITHOUT consuming it — so /register can validate
// everything first and only burn the verification once the account is created.
const isEmailVerified = async (email) => {
  const key = `verified:${email}`;
  if (DEV_MODE) { const e = devOtpStore.get(key); return !!(e && Date.now() <= e.expires); }
  return !!(await redis.get(key));
};

const sendOTPViaSMS = async (phone, otp) => {
  if (DEV_MODE) {
    logger.info(`DEV OTP for ${phone}: ${otp}`);
    return { devOtp: otp };
  }

  const twilio = require('twilio')(
    process.env.TWILIO_ACCOUNT_SID,
    process.env.TWILIO_AUTH_TOKEN
  );

  await twilio.messages.create({
    body: `Your Hallune verification code is: ${otp}. Valid for 10 minutes. Do not share this code.`,
    from: process.env.TWILIO_PHONE_NUMBER,
    to: phone,
  });

  return { sent: true };
};

module.exports = { generateOTP, storeOTP, verifyOTP, sendOTPViaSMS, markEmailVerified, consumeEmailVerified, isEmailVerified };
