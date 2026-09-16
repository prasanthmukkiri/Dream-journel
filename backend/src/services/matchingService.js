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
// MIN_SIMILARITY — recalibrated 2026-09-16, and the reason it moved matters.
//
// The old 0.80 was measured on a corpus that was two-thirds SEEDED: ~102 of 147
// public dreams came from seed_dreams.js, written in one literary voice. Dreams
// sharing an author's style score high on each other whatever they're about, so
// 0.80 described the seed data, not dreaming. Applied to what real people
// actually write — "Love", "MAGIC POT", "Deth parsan in a dream", short and in
// their own English — it matched 5 of 45 real dreams and threw away obviously
// right pairs: "The Night My Teeth Quit 😂" and "Teeth Like Chalk" sit at 0.7289.
//
// Measured on REAL dreams only (seeds excluded), 180-day window:
//   0.80 -> 11% of dreams matched   0.76 -> 31%   0.74 -> 51%   0.72 -> 67%
//
// 0.74 is the deliberate middle: it reaches half of real dreams while staying
// clear of the 0.70 floor where anything matches anything. It is a starting
// point, not a constant of nature — recheck it once real volume has displaced
// the seed data, since every number above was taken when 45 real dreams existed.
const MIN_SIMILARITY = 0.74;

// How far back to look for a partner dream.
//
// This was 30 days, which silently made matching dead on arrival: only 14 public
// dreams fall inside any given 30 days, the highest cross-user similarity among
// them is 0.7627, and so `dream_matches` held exactly ZERO rows in production.
// No threshold change could have fixed that — there was nothing in range to match.
//
// At 180 days the same 0.80 gate matches 62 of 147 dreams (42%) and reaches 51 of
// 76 users (67%). Dreams don't expire the way a feed does: two people who dreamt
// the same thing months apart is still the thing the feature promises, so a wide
// window costs nothing in meaning. It's also cheaper, not dearer — a less
// restrictive date filter lets the pgvector index do more of the work, and
// MAX_MATCHES still caps what any one dream produces.
const DEFAULT_WINDOW_DAYS = 180;

// Matches scale with the size of the catalogue: over the current 180-day window
// a matched dream averages ~2 partners, and that grows with the corpus. The cap,
// not the threshold, is what stops this becoming notification spam as Hallune
// grows — lower the cap before touching MIN_SIMILARITY.
const MAX_MATCHES = 3;

// Second path: a SHARED SYMBOL plus a lower semantic floor.
//
// Measured 2026-09-16 on the real (non-synthetic) corpus, only one pair in the
// whole catalogue cleared 0.80 semantic similarity — while obviously-alike
// dreams sat just underneath it. "Falling from a very high point" and "Falling
// Through Clouds", by two different people, score 0.7119.
//
// A shared symbol alone is too loose: "night" and "sleep" pair dreams that have
// nothing to do with each other. Symbol RARITY does not separate them either —
// measured, "night" appears in 3.1% of dreams and "falling" in 2.3%, so an
// IDF-style stop-list cannot tell them apart. What does separate them is
// whether the symbol is what the dream is ABOUT rather than its scenery, and
// that is exactly what the embedding already measures. So: require both.
//
// On the real corpus this admits 3 pairs and rejects 7:
//   admit   [stars] 0.7318, [stars] 0.7204, [falling] 0.7119
//   reject  [journey] 0.6812, [falling] 0.6756, [sleep] 0.6628,
//           [family] 0.6304, [travel] 0.6186, [night] 0.5997, [night] 0.5656
//
// It only ever ADDS to what the 0.80 path found, never replaces it, and it
// names the shared symbol so the apps can say "you both dreamt about falling".
const SYMBOL_PATH_MIN_SIMILARITY = 0.70;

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

// The dream's vector as a pgvector literal, embedding it on the spot if the
// composer hasn't got there yet. Shared by both embedding-based paths so they
// can't disagree about whether this dream has one.
async function getVector(dreamId) {
  return (await pool.query('SELECT embedding::text AS e FROM dreams WHERE id = $1', [dreamId])).rows[0]?.e
    || (await ensureEmbedding(dreamId));
}

// Semantic: nearest neighbours by embedding, then keep only genuinely close ones.
async function semanticMatches(dreamId, mine, mySymbols, windowDays, vec) {
  if (!vec) return null; // no vector at all → caller falls back to symbols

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
        AND u.is_seed = false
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

// Shared symbol AND a lower semantic floor — see SYMBOL_PATH_MIN_SIMILARITY.
// Tops up the semantic path; never replaces it. `exclude` is the set of dream
// ids it already found, so a pair is never offered twice.
async function sharedSymbolMatches(dreamId, mine, mySymbols, windowDays, vec, exclude) {
  if (!vec || !mySymbols.length) return [];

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
        AND u.is_seed = false
        AND d.created_at > NOW() - make_interval(days => $4::int)
        AND d.symbols && $6::text[]
        AND 1 - (d.embedding <=> $2::vector) >= $7
      ORDER BY 1 - (d.embedding <=> $2::vector) DESC
      LIMIT $5`,
    [dreamId, vec, mine.user_id, windowDays, MAX_MATCHES * 4, mySymbols, SYMBOL_PATH_MIN_SIMILARITY]
  );

  return rows
    .filter((r) => !exclude.has(r.id))
    .map((r) => ({
      dream_id_2: r.id,
      other_user: r.user_id,
      other_anonymous: r.is_anonymous === true,
      similarity_score: parseFloat(Number(r.similarity).toFixed(4)),
      // Never empty on this path — the shared symbol is WHY this is a match, and
      // it is what the apps render as "you both dreamt about falling".
      matched_symbols: intersect(mySymbols, r.symbols || []),
    }))
    .filter((m) => m.matched_symbols.length > 0);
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
        AND u.is_seed = false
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
const runDreamMatching = async (dreamId, symbols, windowDays = DEFAULT_WINDOW_DAYS, notify = true) => {
  try {
    const mine = (await pool.query(
      `SELECT d.user_id, d.title, d.is_anonymous, d.symbols, u.allow_matches, u.is_seed
         FROM dreams d JOIN users u ON u.id = d.user_id
        WHERE d.id = $1`,
      [dreamId]
    )).rows[0];
    if (!mine) return;
    if (mine.allow_matches === false) return; // the author opted out of matching
    // Seeded demo accounts are excluded from BOTH directions. The query below
    // already refuses them as partners; this stops a seed dream initiating a
    // match — which would notify a real person about a dream whose author is
    // fictional. See migrate_seed_flag.js for how the flag is set.
    if (mine.is_seed === true) return;

    const mySymbols = (Array.isArray(symbols) && symbols.length ? symbols : mine.symbols) || [];

    // Pass the vector as a literal (not a subquery) so pgvector can use the
    // index, and compute it once for both embedding-based paths.
    const vec = await getVector(dreamId);

    // Three paths, in order of confidence:
    //   1. semantic        — genuinely close by meaning (>= MIN_SIMILARITY)
    //   2. shared symbol   — the same concrete image, plus a lower floor
    //   3. symbol overlap  — ONLY when this dream has no vector at all
    //
    // 2 tops up 1 rather than competing with it, so a dream that already found
    // three strong semantic matches is unaffected. Note semanticMatches returns
    // null (no vector) vs [] (a vector, but nothing close enough) — only null
    // falls through to the old fallback.
    let matches = await semanticMatches(dreamId, mine, mySymbols, windowDays, vec);
    if (matches === null) {
      matches = await symbolMatches(dreamId, mine, mySymbols, windowDays);
    } else if (matches.length < MAX_MATCHES) {
      const seen = new Set(matches.map((m) => m.dream_id_2));
      const extra = await sharedSymbolMatches(dreamId, mine, mySymbols, windowDays, vec, seen);
      matches = [...matches, ...extra].slice(0, MAX_MATCHES);
    }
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
