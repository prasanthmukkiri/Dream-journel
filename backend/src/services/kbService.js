// ─────────────────────────────────────────────────────────────────────────
//  Support KB retrieval — the "R" in RAG.
//
//  Embeds the user's question and finds the closest help articles by cosine
//  similarity over kb_articles.embedding (pgvector + HNSW), so "money got cut
//  but no coins" finds the payment article without sharing a single keyword
//  with its title.
//
//  Two deliberate choices, both from measuring real phrasings against the
//  seeded KB:
//   • Return top-K, not top-1. Two plausible articles often land within ~1pt
//     of each other ("block someone" vs "message requests"), so the answering
//     model must see several candidates — blindly taking top-1 answers the
//     wrong question on close calls.
//   • Degrade to keyword search when embeddings are unavailable (missing key,
//     quota, or an un-embedded article), so support never goes dark.
//
//  Nothing here talks to an LLM — this only *finds* grounding material.
// ─────────────────────────────────────────────────────────────────────────
const pool = require('../config/database');
const logger = require('../config/logger');
const { embedText, toVectorLiteral, hasKey } = require('./embeddingService');

// ── Tuning ───────────────────────────────────────────────────────────────
// Scores are cosine similarity in [0,1]. Measured against the seeded KB:
// a correct match lands ~0.67–0.75; unrelated articles fall to ~0.52–0.58.
const DEFAULT_LIMIT = 3;
const MIN_SCORE = 0.55;      // below this it's noise — drop it
const CONFIDENT_SCORE = 0.62; // below this we don't trust the KB to answer alone

const FIELDS = 'slug, category, title, answer, action_label, action_route, priority';

const shape = (r) => ({
  slug: r.slug,
  category: r.category,
  title: r.title,
  answer: r.answer,
  action: r.action_route ? { label: r.action_label, route: r.action_route } : null,
  score: r.score != null ? Number(r.score) : null,
});

// Semantic search over embeddings (preferred path).
async function vectorSearch(question, limit) {
  if (!hasKey()) return null;
  const vec = await embedText(question);
  if (!vec) return null;
  const { rows } = await pool.query(
    `SELECT ${FIELDS}, 1 - (embedding <=> $1::vector) AS score
       FROM kb_articles
      WHERE is_active = true AND embedding IS NOT NULL
      ORDER BY embedding <=> $1::vector
      LIMIT $2`,
    [toVectorLiteral(vec), limit]
  );
  return rows.map(shape);
}

// Keyword fallback — no embeddings required. Coarse, but better than nothing.
//
// Deliberately matches ONLY the curated retrieval fields (title / keywords /
// question_variants) and never the free-text answer body: prose contains filler
// that produces confident-looking nonsense (a query for "a poem about cats"
// matched an article whose answer said "takes about a minute"). Results are
// ranked by how many distinct query terms hit, so a 1-word fluke sorts last.
const STOP = new Set(['the', 'and', 'for', 'you', 'your', 'how', 'why', 'what', 'can', 'did', 'does',
  'not', 'but', 'get', 'got', 'was', 'are', 'this', 'that', 'with', 'from', 'have', 'has', 'when',
  'want', 'need', 'help', 'please', 'app', 'echo', 'my', 'me', 'i', 'a', 'is', 'it', 'to', 'of', 'on', 'in',
  'about', 'just', 'like', 'some', 'any', 'there', 'here', 'them', 'they', 'been', 'will', 'would',
  'could', 'should', 'tell', 'make', 'give', 'know', 'were', 'then', 'than', 'over', 'into', 'out',
  'now', 'still', 'again', 'very', 'much', 'more', 'why', 'who', 'where', 'which', 'and']);

async function keywordSearch(question, limit) {
  const words = String(question || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
  if (!words.length) return [];
  const patterns = words.map((w) => `%${w}%`);
  const { rows } = await pool.query(
    `SELECT ${FIELDS},
            ( (CASE WHEN title ILIKE ANY($1) THEN 2 ELSE 0 END)
            + (SELECT COUNT(*) FROM unnest(keywords)          k WHERE k ILIKE ANY($1))
            + (SELECT COUNT(*) FROM unnest(question_variants) v WHERE v ILIKE ANY($1)) ) AS hits
       FROM kb_articles
      WHERE is_active = true
        AND (
          title ILIKE ANY($1)
          OR EXISTS (SELECT 1 FROM unnest(keywords)          k WHERE k ILIKE ANY($1))
          OR EXISTS (SELECT 1 FROM unnest(question_variants) v WHERE v ILIKE ANY($1))
        )
      ORDER BY hits DESC, priority DESC, title ASC
      LIMIT $2`,
    [patterns, limit]
  );
  return rows.map((r) => ({ ...shape(r), score: null, viaKeyword: true, hits: Number(r.hits) }));
}

/**
 * Find the best grounding articles for a user question.
 * @returns {{ articles: Array, topScore: number|null, confident: boolean, mode: 'vector'|'keyword'|'none' }}
 */
async function searchKb(question, { limit = DEFAULT_LIMIT, minScore = MIN_SCORE } = {}) {
  const q = String(question || '').trim();
  if (!q) return { articles: [], topScore: null, confident: false, mode: 'none' };

  try {
    const vec = await vectorSearch(q, limit);
    if (vec && vec.length) {
      const kept = vec.filter((a) => a.score >= minScore);
      if (kept.length) {
        const topScore = kept[0].score;
        return { articles: kept, topScore, confident: topScore >= CONFIDENT_SCORE, mode: 'vector' };
      }
      // Vector search ran but everything was noise — fall through to keywords
      // rather than confidently returning an unrelated article.
    }
  } catch (err) {
    logger.warn('KB vector search failed, falling back to keywords', { error: err.message });
  }

  try {
    const kw = await keywordSearch(q, limit);
    return { articles: kw, topScore: null, confident: false, mode: kw.length ? 'keyword' : 'none' };
  } catch (err) {
    logger.warn('KB keyword search failed', { error: err.message });
    return { articles: [], topScore: null, confident: false, mode: 'none' };
  }
}

// Direct fetch for citations / deep links.
async function getArticle(slug) {
  const { rows } = await pool.query(
    `SELECT ${FIELDS} FROM kb_articles WHERE slug = $1 AND is_active = true`, [slug]
  );
  return rows[0] ? shape(rows[0]) : null;
}

module.exports = { searchKb, getArticle, MIN_SCORE, CONFIDENT_SCORE, DEFAULT_LIMIT };
