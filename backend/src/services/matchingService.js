const pool = require('../config/database');
const logger = require('../config/logger');

// Dream matching — "two people dreamt the same thing".
//
// Two strategies, in order of preference:
//
//   1. SEMANTIC (default). Cosine similarity between dream embeddings, which is
//      what similarity actually means: "chased through a forest" and "running
//      from something in the woods" match even with no words in common.
//   2. SYMBOLS (fallback). The original set-overlap rule, used only when a dream
//      has no embedding — no GEMINI_API_KEY, or a row that predates the backfill.
//
// Symbol overlap alone matched *labels*, not dreams: "snake" never met
// "serpent", and requiring 85% of the larger symbol set meant dreams with fewer
// than 7 symbols needed an identical list. Across 6,611 real cross-user pairs
// exactly one cleared it.
//
// MIN_SIMILARITY is calibrated against the live corpus (8,697 cross-user pairs):
// similarity is compressed into 0.53–0.86 with a 0.68 median, so 0.80 sits near
// p99 — about one match per new dream — while 0.78 gives three and 0.76 gives
// eight. There is no natural cliff in the distribution; this is a volume dial.
const MIN_SIMILARITY = 0.80;

// Matches scale with the size of the catalogue: 0.80 yields ~1 per dream today
// and would yield ~10 at ten times the dreams. The cap, not the threshold, is
// what stops this becoming notification spam as Hallune grows.
const MAX_MATCHES = 3;

// Fallback path only: fraction of the LARGER symbol set that must be shared.
const MIN_SYMBOL_SCORE = 0.85;

// Sorted, so the shared-symbol list is identical whichever dream is "mine".
// A match is stored once per direction and the matches endpoint UNIONs both
// halves; an array that differed only in order made UNION treat the two rows as
// distinct and showed the same pair to the user twice.
const intersect = (a = [], b = []) => a.filter((s) => b.includes(s)).sort();

// A dream can reach matching before its vector has been written (the composer
// embeds in the background, and publish can arrive at any point after). Compute
// it here rather than silently degrading to symbol overlap.
async function ensureEmbedding(dreamId) {
  try {
    const { embedText, dreamEmbeddingText, toVectorLiteral } = require('./embeddingService');
    const d = (await pool.query(
      'SELECT id, title, transcript, symbols, themes, mood FROM dreams WHERE id = $1', [dreamId]
    )).rows[0];
    if (!d) return null;
    const v = await embedText(dreamEmbeddingText(d));
    if (!v) return null;
    const lit = toVectorLiteral(v);
    await pool.query('UPDATE dreams SET embedding = $1::vector WHERE id = $2', [lit, dreamId]);
    return lit;
  } catch (_) { return null; }
}

// Semantic: nearest neighbours by embedding, then keep only genuinely close ones.
async function semanticMatches(dreamId, mine, mySymbols, windowDays) {
  // Pass the vector as a literal (not a subquery) so pgvector can use the index.
  const vec = (await pool.query('SELECT embedding::text AS e FROM dreams WHERE id = $1', [dreamId])).rows[0]?.e
    || (await ensureEmbedding(dreamId));
  if (!vec) return null; // still nothing → caller falls back to symbols

  const { rows } = await pool.query(
    `SELECT d.id, d.user_id, d.symbols, d.is_anonymous,
            1 - (d.embedding <=> $2::vector) AS similarity
       FROM dreams d
       JOIN users u ON u.id = d.user_id
      WHERE d.id <> $1
        AND d.user_id <> $3
        AND d.is_public = true
        AND d.embedding IS NOT NULL
        AND u.allow_matches = true
        AND d.created_at > NOW() - make_interval(days => $4::int)
      ORDER BY d.embedding <=> $2::vector
      LIMIT $5`,
    [dreamId, vec, mine.user_id, windowDays, MAX_MATCHES * 4]
  );

  return rows
    .filter((r) => Number(r.similarity) >= MIN_SIMILARITY)
    .slice(0, MAX_MATCHES)
    .map((r) => ({
      dream_id_2: r.id,
      other_user: r.user_id,
      other_anonymous: r.is_anonymous === true,
      similarity_score: parseFloat(Number(r.similarity).toFixed(4)),
      // May be empty — a semantic match doesn't need shared symbols. Used for
      // the "you matched on X, Y" copy, which falls back when there are none.
      matched_symbols: intersect(mySymbols, r.symbols || []),
    }));
}

// Fallback: the original symbol-overlap rule, for dreams without an embedding.
async function symbolMatches(dreamId, mine, mySymbols, windowDays) {
  if (mySymbols.length < 2) return [];
  const { rows } = await pool.query(
    `SELECT d.id, d.symbols, d.user_id, d.is_anonymous
       FROM dreams d
       JOIN users u ON u.id = d.user_id
      WHERE d.id <> $1
        AND d.user_id <> $4
        AND d.is_public = true
        AND u.allow_matches = true
        AND d.created_at > NOW() - make_interval(days => $3::int)
        AND d.symbols && $2::text[]`,
    [dreamId, mySymbols, windowDays, mine.user_id]
  );

  const out = [];
  for (const other of rows) {
    const shared = intersect(mySymbols, other.symbols || []);
    if (shared.length < 2) continue;
    const score = shared.length / Math.max(mySymbols.length, (other.symbols || []).length);
    if (score < MIN_SYMBOL_SCORE) continue;
    out.push({
      dream_id_2: other.id,
      other_user: other.user_id,
      other_anonymous: other.is_anonymous === true,
      similarity_score: parseFloat(score.toFixed(4)),
      matched_symbols: shared,
    });
  }
  return out.sort((a, b) => b.similarity_score - a.similarity_score).slice(0, MAX_MATCHES);
}

// Match a dream against other public dreams and notify both sides. windowDays is
// configurable so a one-time backfill can match across all history; notify=false
// creates the matches silently.
const runDreamMatching = async (dreamId, symbols, windowDays = 30, notify = true) => {
  try {
    const mine = (await pool.query(
      `SELECT d.user_id, d.title, d.is_anonymous, d.symbols, u.allow_matches
         FROM dreams d JOIN users u ON u.id = d.user_id
        WHERE d.id = $1`,
      [dreamId]
    )).rows[0];
    if (!mine) return;
    if (mine.allow_matches === false) return; // the author opted out of matching

    const mySymbols = (Array.isArray(symbols) && symbols.length ? symbols : mine.symbols) || [];

    // Semantic first; symbols only when this dream has no vector to compare.
    const matches = (await semanticMatches(dreamId, mine, mySymbols, windowDays))
      || (await symbolMatches(dreamId, mine, mySymbols, windowDays));
    if (!matches.length) return 0;

    const values = matches.map((_, i) => `(gen_random_uuid(), $${i * 4 + 1}, $${i * 4 + 2}, $${i * 4 + 3}, $${i * 4 + 4})`).join(', ');
    const params = matches.flatMap((m) => [dreamId, m.dream_id_2, m.similarity_score, m.matched_symbols]);
    await pool.query(
      `INSERT INTO dream_matches (id, dream_id_1, dream_id_2, similarity_score, matched_symbols)
       VALUES ${values} ON CONFLICT DO NOTHING`,
      params
    );

    if (!notify) return matches.length; // backfill: create matches without notifying

    // Notify each matched dreamer, and give the poster one summary.
    //
    // An anonymous dream must not name its author here. The notification's actor
    // is what the apps render as a username + avatar (and tap through to), so an
    // anonymous match would otherwise reveal exactly what the poster chose to
    // hide. Blank the actor on both sides: the poster stays hidden from the
    // people they matched, and an anonymous match stays hidden from the poster.
    const push = require('./pushService');
    const meAsActor = mine.is_anonymous ? null : mine.user_id;
    for (const m of matches) {
      const symText = m.matched_symbols.slice(0, 2).join(', ');
      // A semantic match often shares no symbols — say what happened instead of
      // naming nothing.
      const message = symText
        ? `Someone else dreamt about ${symText} — you matched!`
        : 'Someone had a dream a lot like yours — you matched!';
      await pool.query(
        `INSERT INTO notifications (user_id, actor_id, type, dream_id, message) VALUES ($1,$2,'match',$3,$4)`,
        [m.other_user, meAsActor, dreamId, message]
      ).catch(() => {});
      // `from` is a deep-link target — omit it for an anonymous dream so the
      // push itself can't be used to open the author's profile.
      const data = mine.is_anonymous ? { type: 'match' } : { type: 'match', from: mine.user_id };
      push.pushToUser(m.other_user, {
        title: 'Dream match ✨',
        body: symText ? `You matched on ${symText}` : 'Someone dreamt something a lot like you did',
        data,
      }).catch(() => {});
    }
    const namedMatch = matches.find((m) => !m.other_anonymous) || null;
    await pool.query(
      `INSERT INTO notifications (user_id, actor_id, type, dream_id, message) VALUES ($1,$2,'match',$3,$4)`,
      [mine.user_id, namedMatch ? namedMatch.other_user : null, dreamId,
       `Your dream matched ${matches.length} ${matches.length === 1 ? 'dreamer' : 'dreamers'} ✨`]
    ).catch(() => {});

    return matches.length;
  } catch (err) {
    logger.error('Dream matching failed', { error: err.message, dreamId });
  }
};

module.exports = { runDreamMatching };
