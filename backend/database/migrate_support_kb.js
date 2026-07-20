// ─────────────────────────────────────────────────────────────────────────
//  Support-bot knowledge base — kb_articles + pgvector embeddings.
//  Additive only. Mirrors the dream-embedding setup (768-dim, HNSW cosine).
//
//  RUN IT YOURSELF:   node database/migrate_support_kb.js
//  Then seed + embed:  node database/seed_kb.js
//
//  Each row is ONE self-contained help article the support bot retrieves from
//  (RAG). `question_variants` are the phrasings a user might type — they get
//  folded into the embedded text so retrieval matches real questions, not just
//  the title. The bot answers ONLY from these `answer` bodies, so accuracy here
//  is the whole ballgame.
// ─────────────────────────────────────────────────────────────────────────
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const EMBED_DIM = 768; // Google text-embedding (gemini-embedding-001), matches dreams

const migration = `
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS kb_articles (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug              TEXT UNIQUE NOT NULL,            -- stable id for updates + citations
  category          TEXT NOT NULL,                  -- coins | ai | account | privacy | matching | messaging | moderation | technical | policy
  title             TEXT NOT NULL,
  question_variants TEXT[] NOT NULL DEFAULT '{}',    -- phrasings users type (boosts retrieval)
  answer            TEXT NOT NULL,                  -- the grounded answer the bot must stick to
  keywords          TEXT[] NOT NULL DEFAULT '{}',    -- extra retrieval hints
  action_label      TEXT,                           -- e.g. "Open Coin Store"
  action_route      TEXT,                           -- semantic deep-link hint, e.g. "coins"
  priority          INTEGER NOT NULL DEFAULT 0,      -- tiebreaker for high-value articles
  source            TEXT NOT NULL DEFAULT 'authored',
  is_active         BOOLEAN NOT NULL DEFAULT true,
  embedding         vector(${EMBED_DIM}),           -- NULL until embed step runs
  created_at        TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at        TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Fast cosine nearest-neighbour retrieval (same index type as dreams)
CREATE INDEX IF NOT EXISTS idx_kb_embedding
  ON kb_articles USING hnsw (embedding vector_cosine_ops);

-- Category / active filters for admin + fallback keyword search
CREATE INDEX IF NOT EXISTS idx_kb_category ON kb_articles(category) WHERE is_active = true;
`;

(async () => {
  console.log('Running support-KB migration…');
  try {
    await pool.query(migration);
    console.log('✓ kb_articles table + HNSW index ready.');
    console.log('  Next: node database/seed_kb.js');
  } catch (err) {
    console.error('✗ Migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
