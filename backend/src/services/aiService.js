const axios = require('axios');
const { GROQ_TEXT_MODEL } = require('../config/aiModels');
const FormData = require('form-data');
const Groq = require('groq-sdk');
const logger = require('../config/logger');

const getGroq = () => new Groq({ apiKey: process.env.GROQ_API_KEY });

// Map an audio mime type to a filename extension Groq Whisper recognises.
// Whisper supports: flac, mp3, mp4, mpeg, mpga, m4a, ogg, opus, wav, webm.
const mimeToExt = (mime = '') => {
  const m = String(mime).toLowerCase();
  if (m.includes('webm')) return 'webm';
  if (m.includes('ogg') || m.includes('opus')) return 'ogg';
  if (m.includes('wav')) return 'wav';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'm4a';
  return 'm4a'; // native default
};

const transcribeAudio = async (audioBuffer, mimeType = 'audio/mp4') => {
  const groq = getGroq();

  // Groq Whisper needs a File-like object; the filename extension must match the
  // real audio format or decoding fails (e.g. browser webm labelled as m4a).
  const { toFile } = require('groq-sdk');
  const file = await toFile(audioBuffer, `dream.${mimeToExt(mimeType)}`, { type: mimeType });

  const transcription = await groq.audio.transcriptions.create({
    file,
    model: 'whisper-large-v3-turbo',
    response_format: 'text',
  });

  const text = typeof transcription === 'string' ? transcription : transcription.text;
  if (!text || !text.trim()) throw new Error('Groq returned empty transcription');
  return text.trim();
};

const analyzeDream = async (transcript) => {
  const groq = getGroq();

  const completion = await groq.chat.completions.create({
    model: GROQ_TEXT_MODEL,
    messages: [
      {
        role: 'system',
        content: 'You are a dream analyst. Always respond with valid JSON only — no markdown, no explanation.',
      },
      {
        role: 'user',
        content: `Analyze this dream and return a JSON object with exactly these fields:
{
  "symbols": ["array", "of", "symbolic", "elements"],
  "emotions": ["array", "of", "emotions"],
  "themes": ["array", "of", "themes"],
  "mood": "one_word_mood",
  "visualDescription": "One detailed paragraph describing the key visual scene of this dream — main subject, setting, colors, lighting",
  "title": "Five word dream title"
}

Dream: "${transcript}"`,
      },
    ],
    temperature: 0.7,
    max_tokens: 1024,
    // JSON mode guarantees a complete, well-formed object. Without it the model
    // occasionally drops the closing brace on longer dreams, which then fails
    // the regex extraction below and loses the whole analysis (mood + symbols).
    response_format: { type: 'json_object' },
  });

  const raw = completion.choices[0].message.content.trim();
  try {
    return JSON.parse(raw);
  } catch {
    // Defensive fallback for any provider that ignores response_format: pull the
    // outermost object, and tolerate a single missing closing brace.
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) return JSON.parse(jsonMatch[0]);
    const open = raw.indexOf('{');
    if (open !== -1) return JSON.parse(raw.slice(open) + '}');
    throw new Error('Groq did not return valid JSON');
  }
};

// ── Dream → image prompt ────────────────────────────────────────────────────
// The single most important rule here is BREVITY. Image models weight the
// opening words most heavily and dilute everything after, so a long prompt
// buries the very details that make the picture *this dreamer's* dream. The
// concrete subject therefore goes first and the styling is left to the fixed
// anchor below, which is appended once rather than re-invented per prompt.
const STYLE_ANCHOR =
  'Dreamlike cinematic concept art, volumetric light, soft ethereal edges, rich atmospheric depth, highly detailed.';

const NEGATIVE_PROMPT =
  'ugly, deformed, blurry, low quality, bad anatomy, extra limbs, extra fingers, text, watermark, ' +
  'signature, duplicate, collage, split frame, border, cropped';

// Mood → palette. Kept in code rather than in the LLM prompt so it's cheap,
// deterministic, and costs none of the model's attention budget.
const MOOD_PALETTE = {
  scary: 'dark palette, deep shadows, crimson accents',
  nightmare: 'dark palette, deep shadows, crimson accents',
  happy: 'warm gold, soft morning light, amber tones',
  joyful: 'warm gold, soft morning light, amber tones',
  confusing: 'impossible Escher geometry, disorienting perspective',
  romantic: 'lavender mist, rose hues, intimate glow',
  peaceful: 'soft blues, gentle light, still air',
  bittersweet: 'muted blue and amber, wistful light',
  sad: 'desaturated blues, rain-soft light',
  anxious: 'high contrast, motion blur, tense shadows',
};

const paletteFor = (mood) => {
  const key = String(mood || '').toLowerCase();
  return MOOD_PALETTE[Object.keys(MOOD_PALETTE).find((m) => key.includes(m))] || '';
};

const buildStabilityPrompt = async (dreamData) => {
  const groq = getGroq();
  const { transcript, title, symbols = [], emotions = [], mood, visualDescription } = dreamData;

  const completion = await groq.chat.completions.create({
    model: GROQ_TEXT_MODEL,
    messages: [
      {
        role: 'system',
        content: `You turn a dream into ONE short image-generation prompt.

RULES:
- 45 words MAXIMUM. Shorter is better. This is a hard limit.
- FIRST clause = the literal main subject and what it is doing, exactly as the dreamer described it. Never open with a generic scene-setter.
- Keep the dreamer's specific, concrete nouns (a grandmother, a mirrored tower, a red door). Those details are the whole point — never generalise them into "a figure" or "a building".
- State the viewpoint if the dream implies one (flying above, looking up, underwater).
- Add at most 3 atmosphere words.
- Do NOT add quality words (8K, hyperrealistic, award-winning) — those are appended separately.
- Do NOT add style words, camera brands, or artist names.
- If the dream references India or Indian culture, keep those specific cultural details.
- Output ONLY the prompt. No quotes, no labels, no explanation.`,
      },
      {
        role: 'user',
        content: `Dream: ${transcript}
${title ? `Title: ${title}` : ''}
${symbols.length ? `Symbols: ${symbols.slice(0, 5).join(', ')}` : ''}
${emotions.length ? `Emotions: ${emotions.slice(0, 3).join(', ')}` : ''}
${mood ? `Mood: ${mood}` : ''}
${visualDescription ? `Scene: ${visualDescription}` : ''}`,
      },
    ],
    temperature: 0.6,
    // Headroom for a reasoning model. gpt-oss-120b spends completion tokens on
    // hidden reasoning BEFORE it emits any content, so a tight ceiling is spent
    // thinking and `content` comes back empty — generateDreamImage then falls
    // back to a raw transcript slice and the user pays 10 coins for an image
    // built from a truncated sentence. Measured: 110 -> finish_reason "length",
    // 0 chars of content; 1000 -> finish_reason "stop", 308 tokens, a real
    // prompt. `reasoning_effort: low` does NOT avoid this. The model stops on
    // its own well under the ceiling, so this costs nothing in practice.
    max_tokens: 1000,
  });

  const core = completion.choices[0].message.content.trim().replace(/^["']|["']$/g, '');
  if (!core) throw new Error('empty prompt from Groq');

  const palette = paletteFor(mood);
  return [core, palette, STYLE_ANCHOR].filter(Boolean).join(' ');
};

// SD 3.5 follows a prompt far more literally than SDXL 1.0 did — it actually
// renders "the grandmother waving on the rooftop" instead of a generic city.
// Overridable so the model can be traded against credit cost without a deploy.
const STABILITY_MODEL = process.env.STABILITY_MODEL || 'sd3.5-large';
const STABILITY_URL = 'https://api.stability.ai/v2beta/stable-image/generate/sd3';

const isTransient = (err) => {
  const status = err.response?.status;
  if (status && status >= 500) return true;              // Stability hiccup
  if (status === 429) return true;                       // rate limited
  return /certificate|ECONNRESET|ETIMEDOUT|ENOTFOUND|socket hang up|timeout/i.test(err.message || '');
};

const callStability = async (prompt) => {
  const form = new FormData();
  form.append('prompt', prompt);
  form.append('negative_prompt', NEGATIVE_PROMPT);
  form.append('model', STABILITY_MODEL);
  form.append('aspect_ratio', '1:1');
  form.append('output_format', 'png');
  // How strictly SD3.5 follows the prompt. Default (unset) drifts toward generic
  // "dreamy" scenes; ~4.5 pulls it back to the dreamer's actual subject without
  // over-saturating. Env-overridable so we can tune adherence without a deploy.
  form.append('cfg_scale', String(process.env.STABILITY_CFG || 4.5));

  const res = await axios.post(STABILITY_URL, form, {
    headers: { Authorization: `Bearer ${process.env.STABILITY_API_KEY}`, Accept: 'image/*', ...form.getHeaders() },
    responseType: 'arraybuffer',
    timeout: 120000,
  });
  return Buffer.from(res.data);
};

const generateDreamImage = async (dreamData) => {
  // dreamData can be a string (legacy) or a full dream object
  const isLegacy = typeof dreamData === 'string';
  let prompt;

  if (isLegacy) {
    prompt = dreamData;
  } else {
    try {
      prompt = await buildStabilityPrompt(dreamData);
    } catch (err) {
      // Degrade to the raw dream rather than to an empty string: the old
      // fallback silently sent "" whenever the analysis had no
      // visualDescription, and an empty prompt yields a meaningless image.
      logger.warn('Groq prompt build failed, using dream text directly', { error: err.message });
      const raw = dreamData.visualDescription || dreamData.transcript || '';
      prompt = raw ? `${raw.slice(0, 300)} ${STYLE_ANCHOR}` : '';
    }
  }

  if (!prompt.trim()) throw new Error('cannot generate an image from an empty prompt');
  logger.info('Stability prompt', { model: STABILITY_MODEL, prompt: prompt.slice(0, 160) });

  // Network interference and provider blips are transient — retry before
  // failing, since failing costs the user their coins and their dream visual.
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return [await callStability(prompt)];
    } catch (err) {
      lastErr = err;
      const detail = err.response?.data ? Buffer.from(err.response.data).toString().slice(0, 200) : err.message;
      if (!isTransient(err) || attempt === 3) {
        logger.error('Stability image generation failed', { attempt, status: err.response?.status, detail });
        break;
      }
      logger.warn('Stability transient failure — retrying', { attempt, detail: String(detail).slice(0, 100) });
      await new Promise((r) => setTimeout(r, attempt * 1500));
    }
  }

  // Deliberately no stock-photo fallback. Substituting an unrelated picture
  // silently gave the dreamer someone else's image and still charged them;
  // callers refund the coins and surface a real error instead.
  throw lastErr || new Error('Stability image generation failed');
};

// ── Bi-monthly "Top Dreams" AI review ───────────────────────────────────────
// Given the period's ranked winners, returns ONE JSON object with an editorial
// "curator's note" for the whole period plus a short blurb per dream. A single
// Groq call keeps this cheap. Caller must degrade gracefully on throw.
const reviewTopDreams = async (periodLabel, dreams) => {
  const groq = getGroq();

  const list = dreams
    .map((d, i) => `${i + 1}. id=${d.id} | "${d.title}" — likes ${d.likes}, comments ${d.comments}, shares ${d.shares}\n   ${(d.body || '').slice(0, 300)}`)
    .join('\n');

  const completion = await groq.chat.completions.create({
    model: GROQ_TEXT_MODEL,
    messages: [
      {
        role: 'system',
        content: `You are the Editorial Curator for Hallune, a dream-sharing platform. You write the editor's note for a hand-picked "Top Dreams" showcase.
Voice: refined, professional, understated — the tone of a respected magazine's editor's note, NOT marketing copy.
Principle: this is a CURATED selection judged on quality and resonance, not a popularity contest. Frame it as a deliberate editorial choice — quality over quantity.
Rules: no exclamation marks, no hype, no clichés ("captivated our imagination", "on a deeper level", "vivid worlds"), no emoji. Be specific and confident. Always respond with valid JSON only — no markdown, no explanation.`,
      },
      {
        role: 'user',
        content: `These are the ${dreams.length} dreams selected for Hallune's ${periodLabel} Top Dreams — chosen for craft and the depth of engagement they earned, not raw volume.

${list}

Return a JSON object with EXACTLY these fields:
{
  "editorial": "A polished 2-3 sentence editor's note framing this period's selection. Make clear these were chosen for quality and resonance — a considered edit, not the loudest posts. Name the moods or themes that distinguished them, without listing dreams individually. Professional and measured; evocative but never gushing.",
  "reviews": [
    { "id": "<the id of the dream>", "review": "One precise sentence on what earns this dream its place — a distinctive image, its emotional craft, or the response it drew. Second person, composed, no hype or spoilers." }
  ]
}

Include exactly one review object for every dream id above. Keep each review under 30 words.`,
      },
    ],
    temperature: 0.6,
    max_tokens: 1200,
  });

  const raw = completion.choices[0].message.content.trim();
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('Groq did not return valid JSON for top-dreams review');
  const parsed = JSON.parse(jsonMatch[0]);
  return {
    editorial: typeof parsed.editorial === 'string' ? parsed.editorial.trim() : null,
    reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
  };
};

module.exports = { transcribeAudio, analyzeDream, generateDreamImage, reviewTopDreams };
