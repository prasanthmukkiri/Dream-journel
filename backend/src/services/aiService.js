const axios = require('axios');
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
    model: 'llama-3.3-70b-versatile',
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
  });

  const raw = completion.choices[0].message.content.trim();
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('Groq did not return valid JSON');
  return JSON.parse(jsonMatch[0]);
};

// Uses Groq to craft a DRYM-spec Stability AI prompt from the full dream context
const buildStabilityPrompt = async (dreamData) => {
  const groq = getGroq();
  const { transcript, title, symbols = [], emotions = [], themes = [], mood, visualDescription } = dreamData;

  const completion = await groq.chat.completions.create({
    model: 'llama-3.3-70b-versatile',
    messages: [
      {
        role: 'system',
        content: `You are DRYM's dream visualization expert.
Your only job is to convert dream descriptions into perfect Stability AI image prompts.

STRICT RULES:
- Always start with: "Surreal dreamscape,"
- Identify the main emotion first and let it drive the entire palette and atmosphere
- Scary dream = dark palette, deep shadows, crimson accents, horror atmosphere
- Happy dream = warm gold, soft morning light, amber tones, joyful energy
- Confusing dream = impossible geometry, M.C. Escher-like surreal architecture, disorienting
- Romantic dream = lavender mist, rose hues, soft glow, intimate warmth
- Flying dream = vast open sky, weightlessness, expansive clouds, freedom
- Chasing dream = motion blur, dark forest, high contrast, adrenaline tension
- Water dream = deep teal, mirror reflections, fluid motion, submerged light
- If the dream mentions India, Indian people, Indian locations, or Indian culture = add subtle Indian architectural or cultural visual elements (temple motifs, marigold garlands, rangoli patterns, sari fabric, etc.)
- Always end with: cinematic lighting, hyperrealistic, 8K resolution, volumetric fog, award-winning concept art, dreamlike soft edges, no text, no watermarks
- Maximum 120 words total
- Return ONLY the Stability AI prompt — zero explanation, zero labels, zero extra text`,
      },
      {
        role: 'user',
        content: `Convert this dream into a Stability AI image prompt:

Title: ${title}
Dreamer's words: ${transcript}
Core symbols: ${symbols.join(', ')}
Emotions: ${emotions.join(', ')}
Themes: ${themes.join(', ')}
Mood: ${mood}
Key visual scene: ${visualDescription}`,
      },
    ],
    temperature: 0.7,
    max_tokens: 200,
  });

  return completion.choices[0].message.content.trim();
};

const generateDreamImage = async (dreamData) => {
  // dreamData can be a string (legacy) or a full dream object
  const isLegacy = typeof dreamData === 'string';
  let optimisedPrompt;

  if (isLegacy) {
    optimisedPrompt = dreamData;
  } else {
    try {
      optimisedPrompt = await buildStabilityPrompt(dreamData);
      logger.info('Built Stability prompt via Groq', { prompt: optimisedPrompt.slice(0, 120) });
    } catch (err) {
      logger.warn('Groq prompt build failed, falling back to visualDescription', { error: err.message });
      optimisedPrompt = dreamData.visualDescription || '';
    }
  }

  try {
    const response = await axios.post(
      'https://api.stability.ai/v1/generation/stable-diffusion-xl-1024-v1-0/text-to-image',
      {
        text_prompts: [
          {
            text: optimisedPrompt,
            weight: 1,
          },
          {
            text: 'ugly, deformed, blurry, low quality, bad anatomy, text, watermark, signature, duplicate, extra limbs, realistic photograph',
            weight: -1,
          },
        ],
        cfg_scale: 8,
        height: 1024,
        width: 1024,
        steps: 40,
        samples: 2,
        style_preset: 'fantasy-art',
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.STABILITY_API_KEY}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        timeout: 90000,
      }
    );
    // Return all generated images as an array of Buffers
    return response.data.artifacts.map(a => Buffer.from(a.base64, 'base64'));
  } catch (err) {
    logger.warn('Stability AI image failed, using fallback', { error: err.message });
    const seed = encodeURIComponent(optimisedPrompt.slice(0, 30));
    const fallbackRes = await axios.get(
      `https://picsum.photos/seed/${seed}/1024/1024`,
      { responseType: 'arraybuffer', timeout: 10000 }
    );
    return [Buffer.from(fallbackRes.data)];
  }
};

module.exports = { transcribeAudio, analyzeDream, generateDreamImage };
