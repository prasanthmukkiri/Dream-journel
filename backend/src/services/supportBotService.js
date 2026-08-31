// ─────────────────────────────────────────────────────────────────────────
//  Support bot — the "G" in RAG.
//
//  Takes a user's support message, retrieves grounding articles via kbService,
//  and asks the LLM to answer USING ONLY those articles. If retrieval finds
//  nothing solid, the bot deliberately stays silent and lets a human answer —
//  a wrong confident answer about refunds or account deletion is far worse
//  than a slightly slower human reply.
//
//  Design rules that matter:
//   • Grounded only. The model never answers from its own knowledge, so it
//     can't invent prices, policies, or steps that don't exist in Hallune.
//   • Silence is a valid output. `answered:false` → escalate to a human.
//   • The model may also self-abstain (ABSTAIN sentinel) if the retrieved
//     articles don't actually cover the question — retrieval scoring isn't
//     perfect, so the model gets the final say.
//   • We never claim to be human. The reply is labelled as the assistant.
// ─────────────────────────────────────────────────────────────────────────
const Groq = require('groq-sdk');
const { GROQ_TEXT_MODEL } = require('../config/aiModels');
const logger = require('../config/logger');
const { searchKb } = require('./kbService');

const getGroq = () => new Groq({ apiKey: process.env.GROQ_API_KEY });
const hasLLM = () => !!process.env.GROQ_API_KEY;

// The model emits this exactly when the articles don't answer the question.
const ABSTAIN = 'ABSTAIN';

// Phrases that should always reach a person, regardless of what retrieval finds.
// Billing disputes and account deletion are high-stakes; anger deserves a human.
const HUMAN_REQUIRED = /\b(human|agent|person|representative|manager|speak to someone|real person|talk to someone)\b/i;
// Trailing \b deliberately omitted on stems (fraud, hack, scam, steal…) so this
// also catches "fraudulently", "hacked", "scammed", "stealing" — a fraud report
// worded in the past tense must NOT slip through to priority 0.
const HIGH_STAKES = /\b(refund|chargeback|fraud|stolen|steal|unauthori[sz]ed|legal|lawyer|police|hack|scam)/i;

const SYSTEM_PROMPT = `You are Hallune's support assistant. Hallune is a dream-journaling social app.

You will be given HELP ARTICLES and a USER MESSAGE.

RULES:
- Answer using ONLY the facts in the HELP ARTICLES. Never use outside knowledge.
- Never invent prices, coin amounts, timeframes, menu paths, or policies. If a number or step is not in the articles, do not state it.
- If the articles do not actually answer the user's question, reply with exactly: ${ABSTAIN}
- Keep it to 1-3 short sentences. Warm, plain, direct. No corporate filler.
- Write as "we"/"you". Do not mention "articles", "context", "documentation", or that you were given anything.
- Do not greet or sign off. Just answer.
- If the user is reporting something broken that the articles can't resolve, reply ${ABSTAIN}.
- Never claim to be a human, and never promise a refund, credit, or exception.`;

const buildUserPrompt = (question, articles) => {
  const kb = articles
    .map((a, i) => `[${i + 1}] ${a.title}\n${a.answer}`)
    .join('\n\n');
  return `HELP ARTICLES:\n${kb}\n\nUSER MESSAGE:\n${question}`;
};

/**
 * Try to answer a support question from the knowledge base.
 * @returns {{ answered:boolean, text:string|null, reason:string, articles:Array, action:object|null, topScore:number|null }}
 */
async function answerQuestion(question) {
  const q = String(question || '').trim();
  if (!q) return { answered: false, text: null, reason: 'empty', articles: [], action: null, topScore: null };

  // 1) Hard routes to a human — never try to handle these ourselves.
  if (HUMAN_REQUIRED.test(q)) {
    return { answered: false, text: null, reason: 'human_requested', articles: [], action: null, topScore: null };
  }
  if (HIGH_STAKES.test(q)) {
    return { answered: false, text: null, reason: 'high_stakes', articles: [], action: null, topScore: null };
  }

  // 2) Retrieve grounding material.
  const { articles, topScore, confident, mode } = await searchKb(q);
  if (!articles.length) {
    return { answered: false, text: null, reason: 'no_match', articles: [], action: null, topScore };
  }
  // Keyword-only hits are too coarse to answer from confidently.
  if (mode !== 'vector' || !confident) {
    return { answered: false, text: null, reason: 'low_confidence', articles, action: null, topScore };
  }

  // 3) Ground the model on those articles.
  if (!hasLLM()) {
    return { answered: false, text: null, reason: 'llm_unavailable', articles, action: null, topScore };
  }

  try {
    const completion = await getGroq().chat.completions.create({
      model: GROQ_TEXT_MODEL,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: buildUserPrompt(q, articles) },
      ],
      temperature: 0.2,      // low — this is factual retrieval, not creative writing
      // Headroom for the reasoning model. A truncated reply is empty, which the
      // caller cannot distinguish from a deliberate ABSTAIN — so it would be
      // filed as "articles did not cover it" and quietly skew which KB gaps the
      // team thinks it has.
      max_tokens: 600,
    });

    const raw = (completion.choices?.[0]?.message?.content || '').trim();
    if (!raw || raw.toUpperCase().includes(ABSTAIN)) {
      return { answered: false, text: null, reason: 'model_abstained', articles, action: null, topScore };
    }

    // Surface the top article's deep-link so the UI can offer a real next step.
    const action = articles[0]?.action || null;
    return { answered: true, text: raw, reason: 'ok', articles, action, topScore };
  } catch (err) {
    logger.warn('Support bot generation failed', { error: err.message });
    return { answered: false, text: null, reason: 'llm_error', articles, action: null, topScore };
  }
}

// ── Triage ───────────────────────────────────────────────────────────────
// Turns "why the assistant didn't answer" into something an agent can act on.
// Without this every ticket looks identical and a refund dispute sits behind
// "how do I post a dream".
//
//   2 urgent — money or safety is on the line; answer these first.
//   1 high   — the user explicitly asked for a person, OR the assistant broke
//              (an outage means nobody is getting self-serve answers).
//   0 normal — a genuine question the KB simply doesn't cover yet. These are
//              also the best signal for which articles to write next.
const TRIAGE = {
  high_stakes:     { priority: 2, label: 'Billing / safety' },
  human_requested: { priority: 1, label: 'Asked for a human' },
  llm_error:       { priority: 1, label: 'Assistant error' },
  llm_unavailable: { priority: 1, label: 'Assistant offline' },
  error:           { priority: 1, label: 'Assistant error' },
  no_match:        { priority: 0, label: 'No article matched' },
  low_confidence:  { priority: 0, label: 'Weak match' },
  model_abstained: { priority: 0, label: 'Articles did not cover it' },
  empty:           { priority: 0, label: 'Empty message' },
};

const triageFor = (reason) => TRIAGE[reason] || { priority: 0, label: 'Unhandled' };

/**
 * Classify a ticket for the agent inbox WITHOUT generating an answer.
 * Used when a user messages the human team directly: we want priority and
 * context, but the assistant must not butt into a human conversation (and we
 * shouldn't pay for an LLM call whose answer nobody will read).
 */
async function triageQuestion(question) {
  const q = String(question || '').trim();
  if (!q) return { reason: 'empty', ...triageFor('empty'), sources: [], topScore: null };
  if (HUMAN_REQUIRED.test(q)) return { reason: 'human_requested', ...triageFor('human_requested'), sources: [], topScore: null };
  if (HIGH_STAKES.test(q)) return { reason: 'high_stakes', ...triageFor('high_stakes'), sources: [], topScore: null };
  try {
    const { articles, topScore, confident, mode } = await searchKb(q);
    const reason = !articles.length ? 'no_match'
      : (mode !== 'vector' || !confident) ? 'low_confidence'
      : 'covered'; // KB does cover it — the user still chose a human
    return { reason, ...triageFor(reason), sources: articles.map((a) => a.slug), topScore };
  } catch (_) {
    return { reason: 'error', ...triageFor('error'), sources: [], topScore: null };
  }
}

module.exports = { answerQuestion, triageQuestion, triageFor, ABSTAIN };
