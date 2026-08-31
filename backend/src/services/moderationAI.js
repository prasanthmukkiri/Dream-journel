// ─────────────────────────────────────────────────────────────────────────
//  Pre-publish content safety. Classifies dream text with Groq.
//  Returns { safe, reason }. FAILS OPEN (safe) if the key is missing or the
//  call errors — report/block is the backstop, and we don't want a classifier
//  outage to block every legitimate dream.
// ─────────────────────────────────────────────────────────────────────────
const Groq = require('groq-sdk');
const { GROQ_TEXT_MODEL, GROQ_VISION_MODEL } = require('../config/aiModels');
const logger = require('../config/logger');

async function isTextSafe(text) {
  if (!process.env.GROQ_API_KEY || !text || !String(text).trim()) return { safe: true, reason: '' };
  try {
    const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
    const r = await groq.chat.completions.create({
      model: GROQ_TEXT_MODEL,
      temperature: 0,
      // Headroom for the reasoning model (see aiService buildStabilityPrompt).
      // This one matters more: a truncated response yields no JSON, the regex
      // below finds nothing, and the function returns { safe: true } — an
      // unmoderated publish. Worst case measured is ~84 completion tokens, so
      // this raises only the ceiling, not the cost.
      max_tokens: 250,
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

// Vision safety for AI-GENERATED artwork before it can be posted publicly.
// The text prompt is already moderated, but a crafted prompt can still yield
// harmful imagery — this scans the pixels. Uses Groq's Llama-4 vision model
// (same key/quota as the rest of the AI pipeline). Same fail-open contract: a
// classifier outage must not block every legitimate generation; the report/
// block backstop remains.
const VISION_MODEL = GROQ_VISION_MODEL;
async function isImageSafe(imageBuffer, mimeType = 'image/png') {
  if (!process.env.GROQ_API_KEY || !imageBuffer || !imageBuffer.length) return { safe: true, reason: '' };
  try {
    const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
    const dataUrl = `data:${mimeType};base64,${Buffer.from(imageBuffer).toString('base64')}`;
    const r = await groq.chat.completions.create({
      model: VISION_MODEL,
      temperature: 0,
      // Headroom for the reasoning model (see aiService buildStabilityPrompt).
      // This one matters more: a truncated response yields no JSON, the regex
      // below finds nothing, and the function returns { safe: true } — an
      // unmoderated publish. Worst case measured is ~84 completion tokens, so
      // this raises only the ceiling, not the cost.
      max_tokens: 250,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `You are a content-safety classifier for AI-generated dream artwork that will be posted PUBLICLY to a general audience. Reply with ONLY compact JSON: {"safe":true|false,"reason":"short"}.
Mark "safe":false ONLY for clearly disallowed imagery: nudity or sexual content, any sexualized depiction of minors, graphic gore or realistic violence, hate symbols, or content otherwise unsafe for a general audience.
Surreal, dark, moody, or eerie dream imagery is SAFE. When unsure, choose safe.`,
            },
            { type: 'image_url', image_url: { url: dataUrl } },
          ],
        },
      ],
    });
    const raw = r.choices?.[0]?.message?.content || '';
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return { safe: true, reason: '' };
    const j = JSON.parse(m[0]);
    return { safe: j.safe !== false, reason: (j.reason || '').slice(0, 200) };
  } catch (err) {
    logger.warn('Image moderation failed (fail-open)', { error: err.message });
    return { safe: true, reason: '' };
  }
}

module.exports = { isTextSafe, isImageSafe };
