// What the weekly Dream Report notification says.
//
// Kept pure and separate from the scheduler so the thing that decides whether a
// person is worth interrupting — and with what — can be tested without a
// database, a clock, or sending anything to anyone.
//
// ── The rule ────────────────────────────────────────────────────────────
// A notification is only sent when it can say something TRUE and SPECIFIC
// about that person's own dreams. "Your week in dreams" sent to someone who
// recorded nothing is an embarrassment that costs you notification permission
// permanently, and permission is not something you get back.
//
// Measured 2026-09-18 on the real user base: ONE person recorded a dream in the
// last 7 days; 11 recorded something in the last 30. So a strict weekly-only
// rule would reach one person. Hence two tiers:
//
//   RECAP   they journalled this week → recap the week
//   PATTERN they did not, but their journal holds a genuine repeat → surface it
//
// Anyone with neither gets nothing. A new account with no dreams is never told
// about a week it did not have.

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * Decide what (if anything) to send one user this week.
 *
 * @param {object} s
 * @param {number} s.dreamsThisWeek    dreams recorded in the last 7 days
 * @param {number} s.dreamsTotal       dreams they have ever recorded
 * @param {Array<{label:string,count:number}>} s.weekSymbols  symbols from this week
 * @param {Array<{label:string,count:number}>} s.allRecurring symbols seen >1 ever
 * @param {string|null} s.topMood      dominant mood this week, lowercased
 * @returns {{title:string, body:string, kind:'recap'|'pattern'|'journal'}|null}
 */
function weeklyCopy(s = {}) {
  const dreamsThisWeek = Number(s.dreamsThisWeek) || 0;
  const dreamsTotal = Number(s.dreamsTotal) || 0;
  const weekSymbols = Array.isArray(s.weekSymbols) ? s.weekSymbols : [];
  const allRecurring = Array.isArray(s.allRecurring) ? s.allRecurring : [];
  const topMood = typeof s.topMood === 'string' && s.topMood.trim() ? s.topMood.trim() : null;

  // ── Tier 1: they journalled this week ────────────────────────────────
  if (dreamsThisWeek > 0) {
    const repeated = weekSymbols.filter((x) => x && x.count > 1);
    const title = 'Your week in dreams';

    // Most specific thing first: something actually recurred within the week.
    if (repeated.length) {
      const top = repeated[0];
      return {
        kind: 'recap',
        title,
        body: `${top.label} came back ${plural(top.count, 'time', 'times')} this week. See what else repeated.`,
      };
    }
    if (topMood) {
      // "1 dream, mostly terrified" is nonsense — "mostly" needs something to be
      // most OF. Caught by dry-running this against the real user base.
      return {
        kind: 'recap',
        title,
        body: dreamsThisWeek === 1
          ? `One dream this week, and it was ${topMood}. See what it held.`
          : `${plural(dreamsThisWeek, 'dream', 'dreams')}, mostly ${topMood}. See the full picture.`,
      };
    }
    return {
      kind: 'recap',
      title,
      body: `You recorded ${plural(dreamsThisWeek, 'dream', 'dreams')} this week. See what they had in common.`,
    };
  }

  // ── Tier 2: a quiet week, but their journal still says something ─────
  //
  // Requires a REAL repeat, not just "you have dreams". Without that this
  // degrades into "come back!", which is the nag this file exists to avoid.
  // The 3-dream floor keeps a single coincidence from reading as a pattern.
  if (dreamsTotal >= 3 && allRecurring.length) {
    const top = allRecurring[0];
    return {
      kind: 'pattern',
      title: 'Something keeps coming back',
      body: `${top.label} has appeared in ${plural(top.count, 'of your dreams', 'of your dreams')}. Your report has the rest.`,
    };
  }

  // ── Tier 3: a journal worth re-reading, even without a repeat ────────
  //
  // Measured on the real user base: of 11 people eligible, 8 had recorded
  // exactly ONE dream ever. Tiers 1 and 2 reached one person. This tier says
  // the one thing that is still true for someone with a couple of entries —
  // how many they have — and points at a report that does render for them.
  //
  // The floor is 2 rather than 1 deliberately. A report built from a single
  // dream has no pattern in it, and a weekly notification about it would be the
  // same thin message every week. Someone with one dream does not need a
  // report; they need to record another, which is the morning reminder's job.
  if (dreamsTotal >= 2) {
    return {
      kind: 'journal',
      title: 'Your dream report',
      body: `You have ${plural(dreamsTotal, 'dream', 'dreams')} recorded. See what they have in common.`,
    };
  }

  // Nothing true and specific to say — so say nothing.
  return null;
}

module.exports = { weeklyCopy };
