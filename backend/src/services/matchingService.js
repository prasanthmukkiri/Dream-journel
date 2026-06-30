const pool = require('../config/database');
const logger = require('../config/logger');

const runDreamMatching = async (dreamId, symbols) => {
  if (!symbols || symbols.length === 0) return;

  try {
    const query = `
      SELECT id, symbols, user_id
      FROM dreams
      WHERE id != $1
        AND created_at > NOW() - INTERVAL '7 days'
        AND is_public = true
        AND symbols && $2::text[]
    `;
    const { rows } = await pool.query(query, [dreamId, symbols]);

    const matches = [];
    for (const other of rows) {
      const sharedSymbols = symbols.filter((s) => other.symbols.includes(s));
      if (sharedSymbols.length < 2) continue;

      const score = sharedSymbols.length / Math.max(symbols.length, other.symbols.length);

      matches.push({
        dream_id_1: dreamId,
        dream_id_2: other.id,
        similarity_score: parseFloat(score.toFixed(4)),
        matched_symbols: sharedSymbols,
      });
    }

    if (matches.length === 0) return;

    const values = matches
      .map(
        (_, i) =>
          `(gen_random_uuid(), $${i * 4 + 1}, $${i * 4 + 2}, $${i * 4 + 3}, $${i * 4 + 4})`
      )
      .join(', ');

    const params = matches.flatMap((m) => [
      m.dream_id_1,
      m.dream_id_2,
      m.similarity_score,
      m.matched_symbols,
    ]);

    await pool.query(
      `INSERT INTO dream_matches (id, dream_id_1, dream_id_2, similarity_score, matched_symbols)
       VALUES ${values}
       ON CONFLICT DO NOTHING`,
      params
    );
  } catch (err) {
    logger.error('Dream matching failed', { error: err.message, dreamId });
  }
};

module.exports = { runDreamMatching };
