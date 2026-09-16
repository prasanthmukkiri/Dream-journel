// ─────────────────────────────────────────────────────────────────────────
//  Pre-publish content safety. Classifies dream text and generated artwork
//  with Groq.
//
//  Returns { safe, reason, checked }. It still FAILS OPEN — a classifier
//  outage must not block every legitimate dream, and report/block is the
//  backstop — but `checked` now says whether a classifier actually looked.
//
//    checked: true   a model answered, and `safe` is its verdict
//    checked: false  nobody looked: no API key, the call threw, or the reply
//                    could not be parsed. `safe` is true only by default.
//
//  This distinction is the whole point. When Groq decommissioned the old models,
//  both classifiers returned { safe: true } for about ten days and nothing
//  anywhere recorded that content had published unreviewed. Callers persist
//  `checked` so that content is findable afterwards instead of invisible.
// ─────────────────────────────────────────────────────────────────────────
const Groq = require('groq-sdk');
const { GROQ_TEXT_MODEL, GROQ_VISION_MODEL } = require('../config/aiModels');
const logger = require('../config/logger');

// Fail open, but say so. Every unchecked path returns through here.
const OPEN = (why) => {
  logger.warn('Moderation failed open — content may publish unreviewed', { why });
  return { safe: true, reason: '', checked: false };
};

async function isTextSafe(text) {
  // Nothing to classify is vacuously fine — that counts as checked.
  if (!text || !String(text).trim()) return { safe: true, reason: '', checked: true };
  if (!process.env.GROQ_API_KEY) return OPEN('no GROQ_API_KEY');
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
    // A truncated or empty reply is NOT a pass — this is the silent path that
    // published unmoderated content for ten days.
    if (!m) return OPEN('no JSON in reply');
    const j = JSON.parse(m[0]);
    return { safe: j.safe !== false, reason: (j.reason || '').slice(0, 200), checked: true };
  } catch (err) {
    return OPEN(err.message);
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
  // No image produced means nothing to publish — vacuously checked.
  if (!imageBuffer || !imageBuffer.length) return { safe: true, reason: '', checked: true };
  if (!process.env.GROQ_API_KEY) return OPEN('no GROQ_API_KEY');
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
    if (!m) return OPEN('no JSON in reply');
    const j = JSON.parse(m[0]);
    return { safe: j.safe !== false, reason: (j.reason || '').slice(0, 200), checked: true };
  } catch (err) {
    return OPEN(err.message);
  }
}

module.exports = { isTextSafe, isImageSafe };
