/* Hallune icon set — generated from web/public/favicon.svg.
 *
 * Every icon, avatar and splash image derives from the same crescent here, so
 * they can never drift apart. Re-run after any change to the mark:
 *
 *   npm i --no-save sharp && node web/scripts/generate-icons.js
 *
 * sharp is deliberately NOT a project dependency — this runs by hand, rarely.
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const WEB = path.join(__dirname, '..', 'public');
const MOB = path.join(__dirname, '..', '..', 'mobile', 'assets');
const INK = '#0b0a18';

const GRAD = `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#7c3aed"/><stop offset=".55" stop-color="#d946ef"/><stop offset="1" stop-color="#ec4899"/>
  </linearGradient>`;

// mark on a transparent ground, drawn inside a `size` box with optional padding
const mark = (size, { pad = 0, spark = true, flat = null } = {}) => {
  const s = 64, inner = s - pad * 2, k = inner / 64;
  const fill = flat || 'url(#g)';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${s} ${s}">
  <defs>${GRAD}
    <mask id="m"><rect width="${s}" height="${s}" fill="#fff"/><circle cx="${pad + 42.5 * k}" cy="${pad + 23.5 * k}" r="${19 * k}" fill="#000"/></mask>
  </defs>
  <circle cx="${pad + 32 * k}" cy="${pad + 32 * k}" r="${21.5 * k}" fill="${fill}" mask="url(#m)"/>
  ${spark ? `<circle cx="${pad + 45 * k}" cy="${pad + 14.5 * k}" r="${2.7 * k}" fill="${flat || '#22d3ee'}"/>` : ''}
</svg>`;
};

// Mark centred on a solid tile (social avatars, app icons â€” the mark never
// floats on an unknown ground, and a circular crop always has ink behind it).
//
// The crescent's filled mass sits low-left (the bite is taken from the upper
// right), so geometric centring reads as visually low. `nudge` lifts and shifts
// it right by a fraction of the tile to put the optical centre in the middle.
const tile = (size, scale = 0.68, radius = 0, nudge = 0.02) => {
  const m = Math.round(size * scale);
  const ox = Math.round((size - m) / 2 + size * nudge);
  const oy = Math.round((size - m) / 2 - size * nudge);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>${GRAD}
    <mask id="m"><rect width="${size}" height="${size}" fill="#fff"/>
      <circle cx="${ox + m * 42.5 / 64}" cy="${oy + m * 23.5 / 64}" r="${m * 19 / 64}" fill="#000"/></mask>
  </defs>
  <rect width="${size}" height="${size}" rx="${radius}" fill="${INK}"/>
  <circle cx="${ox + m * 32 / 64}" cy="${oy + m * 32 / 64}" r="${m * 21.5 / 64}" fill="url(#g)" mask="url(#m)"/>
  <circle cx="${ox + m * 45 / 64}" cy="${oy + m * 14.5 / 64}" r="${m * 2.7 / 64}" fill="#22d3ee"/>
</svg>`;
};

// 1200x630 link preview: mark + wordmark on the brand ground
const og = () => `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>${GRAD}
    <radialGradient id="glow" cx="76%" cy="8%" r="62%">
      <stop offset="0" stop-color="#7c3aed" stop-opacity=".42"/><stop offset="1" stop-color="#7c3aed" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="10%" cy="92%" r="55%">
      <stop offset="0" stop-color="#ec4899" stop-opacity=".26"/><stop offset="1" stop-color="#ec4899" stop-opacity="0"/>
    </radialGradient>
    <mask id="m"><rect width="1200" height="630" fill="#fff"/><circle cx="${170 + 150 * 42.5 / 64}" cy="${232 + 150 * 23.5 / 64}" r="${150 * 19 / 64}" fill="#000"/></mask>
  </defs>
  <rect width="1200" height="630" fill="${INK}"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <rect width="1200" height="630" fill="url(#glow2)"/>
  <circle cx="${170 + 150 * 32 / 64}" cy="${232 + 150 * 32 / 64}" r="${150 * 21.5 / 64}" fill="url(#g)" mask="url(#m)"/>
  <circle cx="${170 + 150 * 45 / 64}" cy="${232 + 150 * 14.5 / 64}" r="${150 * 2.7 / 64}" fill="#22d3ee"/>
  <text x="366" y="322" fill="#ece9ff" font-family="Georgia, 'Times New Roman', serif" font-size="96" font-weight="600" letter-spacing="-1">Hallune</text>
  <text x="370" y="374" fill="#a29fc4" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="30">Record a dream. See it. Find who dreamt it too.</text>
</svg>`;

const png = async (svg, out, size) => {
  await sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toFile(out);
  const kb = (fs.statSync(out).size / 1024).toFixed(1);
  console.log(`  ${path.basename(out).padEnd(26)} ${String(size).padStart(4)}px   ${kb} KB`);
};

(async () => {
  console.log('\nweb/public');
  await png(mark(512), `${WEB}/icon-512.png`, 512);
  await png(mark(192), `${WEB}/icon-192.png`, 192);
  await png(tile(180, 0.70), `${WEB}/apple-touch-icon.png`, 180);   // iOS masks its own corners
  await png(mark(72, { flat: '#ffffff', spark: false }), `${WEB}/badge-72.png`, 72); // notification badge: monochrome silhouette
  await png(tile(1000, 0.72), `${WEB}/social-avatar.png`, 1000);    // circle crop: art stays well inside r=500

  await sharp(Buffer.from(og())).png({ compressionLevel: 9 }).toFile(`${WEB}/og-image.png`);
  console.log(`  og-image.png               1200x630   ${(fs.statSync(`${WEB}/og-image.png`).size / 1024).toFixed(1)} KB`);

  console.log('\nmobile/assets');
  await png(tile(1024, 0.70), `${MOB}/icon.png`, 1024);
  // Android adaptive icons crop to a circle/squircle: keep art inside the 66% safe zone.
  await png(mark(1024, { pad: 22 }), `${MOB}/adaptive-icon.png`, 1024);
  await png(mark(512), `${MOB}/splashscreen_logo.png`, 512);
  await png(mark(512), `${MOB}/splash.png`, 512);
  console.log('');
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });

