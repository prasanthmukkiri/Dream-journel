// ─────────────────────────────────────────────────────────────────────────
//  Embedding service — Google text-embedding-004 (768-dim) via the
//  already-installed @google/generative-ai. Needs env: GEMINI_API_KEY.
//  Everything degrades gracefully to null when the key/columns aren't ready.
// ─────────────────────────────────────────────────────────────────────────
const { GoogleGenerativeAI } = require('@google/generative-ai');
const feedConfig = require('../config/feedConfig');
const logger = require('../config/logger');

const hasKey = () => !!process.env.GEMINI_API_KEY;

let client = null;
const getModel = () => {
  if (!client) client = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  return client.getGenerativeModel({ model: feedConfig.embedding.model });
};

// Compose the text we embed for a dream (title + mood + symbols + themes + transcript).
const dreamEmbeddingText = (d = {}) => {
  const arr = (x) => (Array.isArray(x) ? x : []);
  return [
    d.title || '',
    d.mood ? `Mood: ${d.mood}` : '',
    arr(d.symbols).length ? `Symbols: ${arr(d.symbols).join(', ')}` : '',
    arr(d.themes).length ? `Themes: ${arr(d.themes).join(', ')}` : '',
    d.transcript || '',
  ].filter(Boolean).join('. ').slice(0, 8000);
};

// → number[768] or null
const embedText = async (text) => {
  if (!hasKey() || !text || !text.trim()) return null;
  try {
    const res = await getModel().embedContent({
      content: { parts: [{ text }] },
      outputDimensionality: feedConfig.embedding.dimension,
    });
    const values = res?.embedding?.values;
    if (!Array.isArray(values) || values.length !== feedConfig.embedding.dimension) {
      logger.warn('Embedding returned unexpected shape', { len: values?.length });
      return null;
    }
    return values;
  } catch (err) {
    logger.warn('Embedding failed', { error: err.message });
    return null;
  }
};

// JS array ⇄ pgvector text literal '[0.1,0.2,...]'
const toVectorLiteral = (arr) => (Array.isArray(arr) ? `[${arr.join(',')}]` : null);
const parseVector = (txt) => {
  if (!txt) return null;
  try { const v = JSON.parse(txt); return Array.isArray(v) ? v : null; } catch { return null; }
};

const cosine = (a, b) => {
  if (!a || !b || a.length !== b.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
};

module.exports = { hasKey, embedText, dreamEmbeddingText, toVectorLiteral, parseVector, cosine };
