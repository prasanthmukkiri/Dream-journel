/* Build c:/dev/ED/brand — a hand-off folder for setting up social profiles.
   Same crescent geometry as web/public/favicon.svg. */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const OUT = path.join(__dirname, '..', '..', 'brand');
const INK = '#0b0a18';
const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "'Segoe UI', Helvetica, Arial, sans-serif";

const dirs = ['vector', 'avatar', 'banner', 'preview'];
fs.mkdirSync(OUT, { recursive: true });
dirs.forEach((d) => fs.mkdirSync(path.join(OUT, d), { recursive: true }));

const GRAD = `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#7c3aed"/><stop offset=".55" stop-color="#d946ef"/><stop offset="1" stop-color="#ec4899"/>
  </linearGradient>`;

// crescent drawn into a box of side `m` at offset (ox,oy); `fill` may be flat
const crescent = (ox, oy, m, fill = 'url(#g)', spark = '#22d3ee', id = 'm') => `
  <mask id="${id}"><rect x="${ox - m}" y="${oy - m}" width="${m * 3}" height="${m * 3}" fill="#fff"/>
    <circle cx="${ox + m * 42.5 / 64}" cy="${oy + m * 23.5 / 64}" r="${m * 19 / 64}" fill="#000"/></mask>
  <circle cx="${ox + m * 32 / 64}" cy="${oy + m * 32 / 64}" r="${m * 21.5 / 64}" fill="${fill}" mask="url(#${id})"/>
  ${spark ? `<circle cx="${ox + m * 45 / 64}" cy="${oy + m * 14.5 / 64}" r="${m * 2.7 / 64}" fill="${spark}"/>` : ''}`;

// ── vector ──────────────────────────────────────────────────────────────────
const markSvg = (fill, spark) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="Hallune">
  <title>Hallune</title>
  <defs>${fill === 'url(#g)' ? GRAD : ''}</defs>${crescent(0, 0, 64, fill, spark)}
</svg>`;

const lockupSvg = (textColor, fill, spark) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 96" width="380" height="96" role="img" aria-label="Hallune">
  <title>Hallune</title>
  <defs>${fill === 'url(#g)' ? GRAD : ''}</defs>${crescent(6, 16, 64, fill, spark)}
  <text x="92" y="63" fill="${textColor}" font-family="Fraunces, ${SERIF}" font-size="54" font-weight="600" letter-spacing="-0.5">Hallune</text>
</svg>`;

fs.writeFileSync(`${OUT}/vector/hallune-mark.svg`, markSvg('url(#g)', '#22d3ee'));
fs.writeFileSync(`${OUT}/vector/hallune-mark-white.svg`, markSvg('#ffffff', '#ffffff'));
fs.writeFileSync(`${OUT}/vector/hallune-mark-ink.svg`, markSvg(INK, INK));
fs.writeFileSync(`${OUT}/vector/hallune-lockup-on-dark.svg`, lockupSvg('#ece9ff', 'url(#g)', '#22d3ee'));
fs.writeFileSync(`${OUT}/vector/hallune-lockup-on-light.svg`, lockupSvg('#14122b', 'url(#g)', '#22d3ee'));
console.log('vector/   5 svg files');

// ── avatars (solid ink tile; art nudged up-right of geometric centre) ───────
const avatar = (size) => {
  const m = Math.round(size * 0.72);
  const ox = Math.round((size - m) / 2 + size * 0.02);
  const oy = Math.round((size - m) / 2 - size * 0.02);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>${GRAD}</defs><rect width="${size}" height="${size}" fill="${INK}"/>${crescent(ox, oy, m)}
</svg>`;
};

// ── banners ─────────────────────────────────────────────────────────────────
// `safeH` centres content inside a platform's visible strip (YouTube crops hard).
const banner = (w, h, { markSize, gap = 46, size = 92, sub = null, subSize = 30, safeH = h }) => {
  const cy = h / 2;
  // Centre on the WIDEST line, not the wordmark — the tagline runs well past
  // "Hallune", so measuring the wordmark alone pushes the whole block right.
  // Ratios are measured from rendered Georgia/Segoe output, not guessed.
  const wordW = size * 4.0;                        // "Hallune" at font-size `size`
  const subW = sub ? subSize * 0.435 * sub.length : 0;
  const textW = Math.max(wordW, subW);
  const total = markSize + gap + textW;
  const x0 = (w - total) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>${GRAD}
    <radialGradient id="a" cx="78%" cy="2%" r="70%"><stop offset="0" stop-color="#7c3aed" stop-opacity=".45"/><stop offset="1" stop-color="#7c3aed" stop-opacity="0"/></radialGradient>
    <radialGradient id="b" cx="12%" cy="98%" r="62%"><stop offset="0" stop-color="#ec4899" stop-opacity=".28"/><stop offset="1" stop-color="#ec4899" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="${INK}"/>
  <rect width="${w}" height="${h}" fill="url(#a)"/><rect width="${w}" height="${h}" fill="url(#b)"/>
  ${crescent(x0, cy - markSize / 2, markSize)}
  <text x="${x0 + markSize + gap}" y="${cy + (sub ? size * 0.06 : size * 0.34)}" fill="#ece9ff" font-family="${SERIF}" font-size="${size}" font-weight="600" letter-spacing="-1">Hallune</text>
  ${sub ? `<text x="${x0 + markSize + gap + 4}" y="${cy + size * 0.66}" fill="#a29fc4" font-family="${SANS}" font-size="${subSize}">${sub}</text>` : ''}
</svg>`;
};

const TAG = 'Record a dream. See it. Find who dreamt it too.';

const jobs = [
  // avatars — the sizes each platform actually asks for
  ['avatar/avatar-1000.png', avatar(1000), 'master, any platform'],
  ['avatar/avatar-800-youtube.png', avatar(800), 'YouTube'],
  ['avatar/avatar-512-discord-play.png', avatar(512), 'Discord, Play Store'],
  ['avatar/avatar-400-x.png', avatar(400), 'X / Twitter'],
  ['avatar/avatar-320-instagram.png', avatar(320), 'Instagram'],
  ['avatar/avatar-300-linkedin.png', avatar(300), 'LinkedIn page'],
  ['avatar/avatar-170-facebook.png', avatar(170), 'Facebook page'],
  // banners
  ['banner/x-header-1500x500.png', banner(1500, 500, { markSize: 150, size: 96, sub: TAG }), 'X header'],
  ['banner/linkedin-cover-1128x376.png', banner(1128, 376, { markSize: 118, size: 74, sub: TAG, subSize: 25 }), 'LinkedIn cover'],
  ['banner/facebook-cover-820x312.png', banner(820, 312, { markSize: 100, size: 62, sub: TAG, subSize: 21, gap: 34 }), 'Facebook cover'],
  ['banner/youtube-banner-2560x1440.png', banner(2560, 1440, { markSize: 210, size: 132, sub: TAG, subSize: 42, gap: 62 }), 'YouTube (safe area centred)'],
  ['banner/play-feature-graphic-1024x500.png', banner(1024, 500, { markSize: 140, size: 88, sub: TAG, subSize: 27 }), 'Play Store feature graphic'],
  // preview
  ['preview/og-image-1200x630.png', banner(1200, 630, { markSize: 150, size: 96, sub: TAG }), 'link previews'],
];

(async () => {
  for (const [file, svg, note] of jobs) {
    const out = path.join(OUT, file);
    await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(out);
    const kb = (fs.statSync(out).size / 1024).toFixed(1);
    console.log(`  ${file.padEnd(44)} ${kb.padStart(6)} KB   ${note}`);
  }
  console.log('');
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
