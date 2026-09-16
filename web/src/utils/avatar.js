/**
 * Fallback avatar for someone with no uploaded picture.
 *
 * Every avatar on the web app used to fall back to api.dicebear.com. Two
 * problems with that: the cartoon faces belong to a different, brighter product
 * than this one — one of them renders as a bright blue smiley in the middle of a
 * dark dream app — and it put a third-party service in the render path of every
 * avatar on every screen. If dicebear is slow, rate-limits, or goes away, every
 * face in the app breaks at once.
 *
 * This draws the same thing the Android app already draws: a deterministic
 * gradient with the person's initial. Inline SVG, so it needs no network at all.
 *
 * The gradients mirror mobile/src/screens/MatchesScreen.js so a given person
 * looks the same on both platforms.
 */
const GRADIENTS = [
  ['#1e40af', '#7c3aed'],
  ['#6d28d9', '#ec4899'],
  ['#0e7490', '#1d4ed8'],
  ['#7c3aed', '#db2777'],
  ['#065f46', '#0e7490'],
  ['#92400e', '#b45309'],
];

// Stable across reloads and across devices: the same name always gets the same
// colours, which is what makes an avatar recognisable at a glance.
const pick = (seed) => {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return GRADIENTS[h % GRADIENTS.length];
};

export function fallbackAvatar(name) {
  const seed = String(name || '?');
  // Intl-aware: takes the first visible character, so a non-Latin name gets its
  // own initial rather than a question mark.
  const initial = (Array.from(seed.trim())[0] || '?').toUpperCase();
  const [from, to] = pick(seed);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/>` +
    `</linearGradient></defs>` +
    `<rect width="96" height="96" fill="url(#g)"/>` +
    `<text x="48" y="49" fill="rgba(255,255,255,0.92)" font-size="44" font-weight="700" ` +
    `font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" ` +
    `text-anchor="middle" dominant-baseline="central">${escapeXml(initial)}</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// The initial comes from a username, which is user-controlled — it must not be
// able to close the <text> element and inject markup into the SVG.
function escapeXml(s) {
  return s.replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]
  ));
}

export default fallbackAvatar;
