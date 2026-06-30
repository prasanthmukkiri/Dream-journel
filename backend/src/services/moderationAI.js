// ─────────────────────────────────────────────────────────────────────────
//  Pre-publish content safety. Classifies dream text with Groq.
//  Returns { safe, reason }. FAILS OPEN (safe) if the key is missing or the
//  call errors — report/block is the backstop, and we don't want a classifier
//  outage to block every legitimate dream.
// ─────────────────────────────────────────────────────────────────────────
const Groq = require('groq-sdk');
const logger = require('../config/logger');

async function isTextSafe(text) {
  if (!process.env.GROQ_API_KEY || !text || !String(text).trim()) return { safe: true, reason: '' };
  try {
    const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
    const r = await groq.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      temperature: 0,
      max_tokens: 120,
      messages: [
        {
          role: 'system',
          content: `You are a content-safety classifier for a dream-journal app. Reply with ONLY compact JSON: {"safe":true|false,"reason":"short"}.
Mark "safe":false ONLY for clearly disallowed content: sexual content involving minors, explicit pornographic detail, instructions for serious violence or weapons, credible threats or targeted harassment, hate speech against protected groups, or encouragement/instructions for self-harm.
Ordinary dream content — surreal imagery, falling, being chased, mild fear, death as a theme, romance without explicit detail — is SAFE. When unsure, choose safe.`,
        },
        { role: 'user', content: String(text).slice(0, 4000) },
      ],
    });
    const raw = r.choices?.[0]?.message?.content || '';
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return { safe: true, reason: '' };
    const j = JSON.parse(m[0]);
    return { safe: j.safe !== false, reason: (j.reason || '').slice(0, 200) };
  } catch (err) {
    logger.warn('Moderation check failed (fail-open)', { error: err.message });
    return { safe: true, reason: '' };
  }
}

module.exports = { isTextSafe };
