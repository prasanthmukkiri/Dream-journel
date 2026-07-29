// ─────────────────────────────────────────────────────────────────────────
//  Hallune feed ranking config — SINGLE source of truth for all feed tuning.
//  Every weight, threshold, and candidate count lives here. Tune in one place.
// ─────────────────────────────────────────────────────────────────────────

module.exports = {
  // ── Phase 1 — Following feed ────────────────────────────────────────────
  following: {
    pageSize: 20,
    // A dream is "processed/ready" when its visual exists.
    // (No dedicated status column yet — image_url presence is the proxy.)
    readyRequiresImage: true,
  },

  // ── Phase 2 — For You feed ──────────────────────────────────────────────
  forYou: {
    pageSize: 20,

    // Candidate generation (~180 total, deduped by id)
    candidates: {
      total: 180,
      nearestNeighbours: 80,   // vector search on viewer's taste vector
      recentFromFollows: 40,
      trending: 40,            // last 48h by (dreamt_count + play_count)
      exploration: 20,         // unseen authors the viewer hasn't met
    },

    trendingWindowHours: 48,

    // Scoring weights — MUST sum to 1.0
    weights: {
      similarity: 0.40,        // 1 - cosine_distance(dream.embedding, taste_vector)
      recency: 0.25,           // exp(-age_hours / recencyHalfLifeHours)
      social: 0.20,            // min(1, log(1 + dreamt + play) / socialLogDivisor)
      affinity: 0.10,          // follows / prior-interaction / none
      moodMatch: 0.05,         // dream.mood vs viewer's recent dominant mood
    },

    recencyHalfLifeHours: 48,  // recency = exp(-age_hours / this)
    socialLogDivisor: 6,       // social = min(1, log(1 + dreamt + play) / this)

    affinity: {
      follows: 1,
      priorInteraction: 0.3,
      none: 0,
    },
    moodMatch: {
      match: 1,
      mismatch: 0.5,
    },

    // Diversification: no more than N from one author per window of M items
    diversity: {
      maxPerAuthorPerWindow: 2,
      windowSize: 10,
    },
  },

  // ── Phase 3 — Cold start ────────────────────────────────────────────────
  coldStart: {
    // No taste vector OR fewer authored dreams than this → cold-start ranking
    minAuthoredDreams: 3,
    // While cold we have no taste vector, so we lean on what's popular + fresh,
    // the viewer's onboarding interests, and — importantly — AI-visual dreams.
    // `aiVisual` gives image/video dreams a strong lift so a brand-new user's
    // feed opens rich with AI art (the most striking first impression), then
    // shifts toward their own taste as they interact. Weights sum to 1.0.
    weights: {
      trending: 0.35,
      recency: 0.20,
      interestOverlap: 0.15,
      aiVisual: 0.30,
    },
  },

  // ── Signals ─────────────────────────────────────────────────────────────
  // A listen counts toward taste/social once the listener reaches this fraction.
  playCompletionThreshold: 0.8, // >= 80%

  // ── Embedding step (Phase 2 setup — PENDING your confirmation) ───────────
  // Proposed: Google text-embedding-004 (768-dim) via the already-installed
  // @google/generative-ai. Flip `enabled` on only after embeddings + pgvector
  // are in place and confirmed.
  // Activates automatically once GEMINI_API_KEY is set + migrate_feed.js has run.
  // gemini-embedding-001 is a Matryoshka model → we request 768 dims
  // (fits pgvector's HNSW index, which caps at 2000 dims).
  embedding: {
    enabled: true,
    model: 'gemini-embedding-001',
    dimension: 768,
  },
};
