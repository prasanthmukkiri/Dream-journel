// Groq model IDs, in one place.
//
// These were hardcoded at five call sites. When Groq decommissioned
// `llama-3.3-70b-versatile` (and `meta-llama/llama-4-scout-17b-16e-instruct`),
// every one of them started returning 404 — and because each call site catches
// its own errors and carries on, nothing surfaced. Dream analysis quietly
// returned {}, and BOTH content-safety classifiers quietly returned
// { safe: true }, so roughly ten days of dreams and generated images published
// with no moderation at all.
//
// One constant per role means the next decommission is a one-line change, and
// the env override means it can be done without a deploy.
//
// Chosen 2026-08-29, verified against the live key:
//   openai/gpt-oss-120b — honours response_format json_object and returned the
//     full analyzeDream schema on 3/3 real dreams; scored 6/6 on a labelled
//     moderation set (no false positives on ordinary dark dream content, and
//     it caught both genuinely disallowed samples).
//   qwen/qwen3.8-27b — the only available model that actually accepts image
//     input AND returns the {safe, reason} contract; it correctly described a
//     real test image rather than merely accepting the request. gpt-oss-120b
//     rejects array-form content outright, so it cannot moderate images.
//
// If a model 404s again, the symptom will be silent degradation, not an
// outage. Check these first.
const GROQ_TEXT_MODEL = process.env.GROQ_TEXT_MODEL || 'openai/gpt-oss-120b';
const GROQ_VISION_MODEL = process.env.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b';

module.exports = { GROQ_TEXT_MODEL, GROQ_VISION_MODEL };
