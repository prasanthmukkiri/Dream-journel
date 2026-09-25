/**
 * Post-build prerender for the public routes.
 *
 * Vite ships one index.html with an empty <div id="root">, and vercel.json
 * rewrites every path to it. So every URL in the sitemap was served the same
 * title, the same description and zero body copy — nine pages that look
 * identical and empty to a crawler. Google had nothing to rank, and nothing to
 * tell them apart.
 *
 * This writes a real HTML file per public route: its own <title>, description,
 * canonical and Open Graph tags, and inside #root:
 *   · the page's real first screen, rendered from its own components
 *     (src/staticFrames.jsx) — what a visitor sees until the bundle has run;
 *   · the crawler copy below, hidden from view, for search engines and social
 *     scrapers that never run JS.
 *
 * Safe because main.jsx uses createRoot().render(), which CLEARS the container
 * rather than hydrating it. There is no hydration mismatch to worry about —
 * that would only apply to hydrateRoot(). The app replaces the frame with the
 * same page, so the swap is invisible.
 *
 * Vercel checks the filesystem before applying rewrites, so dist/map/index.html
 * wins over the catch-all for /map. The catch-all itself points at app.html —
 * the untouched shell — because dist/index.html becomes the home page's file
 * here, and every other URL (/dream/:id, /u/:name, …) must not inherit the
 * home page's title, copy and canonical.
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(WEB, 'dist');
const ORIGIN = 'https://hallune.pravshi.com';

const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * One entry per URL in public/sitemap.xml. `body` is what a crawler actually
 * reads, so it has to be the real proposition in plain language — not filler.
 */
const ROUTES = [
  {
    path: '/',
    title: 'Hallune — AI Dream Journal: Record, Visualise & Share Your Dreams',
    description:
      'Record a dream in seconds, watch AI turn it into an image, and find people who dreamt something strikingly similar. A dream journal and a dream-social network in one.',
    h1: 'Your dreams, brought to light.',
    body: [
      'Hallune is an AI dream journal and dream-social network. Speak or type a dream the moment you wake, and Hallune turns it into a vivid image, reads the symbols and emotions inside it, and keeps it in a private journal you can look back through.',
      'Share a dream publicly — or anonymously — and it joins the Dream Feed and the live Dream World map. When someone else dreams something strikingly similar to you, Hallune matches you both so you can talk about it.',
      'Free to start. Available on the web and on Android.',
    ],
  },
  {
    path: '/map',
    chunk: 'src/pages/WorldMap.jsx',
    title: 'Dream World Map — See Dreams Happening Around the World | Hallune',
    description:
      'A live map of dreams from the last 48 hours. Watch new dreams appear in real time, see where people are dreaming tonight, and find dreams that match your own.',
    h1: 'The Dream World map',
    body: [
      'Every public dream posted with a location appears on the Hallune Dream World map as a point of light, for 48 hours. New dreams land live as they are recorded.',
      'Dots are coloured by the mood of the dream, and glowing arcs connect two dreams that matched each other — two people, somewhere in the world, who dreamt the same thing on the same night.',
      'Locations are deliberately coarsened to roughly a kilometre, so a dream never reveals where anyone lives.',
    ],
  },
  {
    path: '/register',
    chunk: 'src/pages/Register.jsx',
    title: 'Create Your Free Hallune Account — AI Dream Journal',
    description:
      'Sign up free and start recording dreams tonight. Get AI dream images, symbol and mood analysis, and matches with people who dream like you.',
    h1: 'Create your Hallune account',
    body: [
      'Signing up takes a moment and costs nothing. New accounts start with coins for their first AI dream visual.',
      'You can record dreams by voice or by typing, keep them private, or post them to the Dream Feed under your name or anonymously.',
    ],
  },
  {
    path: '/login',
    chunk: 'src/pages/Login.jsx',
    title: 'Sign In to Hallune — AI Dream Journal',
    description:
      'Sign in to your Hallune account to record a dream, browse the Dream Feed, and see your dream matches.',
    h1: 'Welcome back',
    body: ['Sign in to reach your dream journal, your matches and your messages.'],
  },
  {
    path: '/privacy',
    chunk: 'src/pages/Privacy.jsx',
    title: 'Privacy Policy | Hallune',
    description:
      'How Hallune handles your dreams, your account data and your location — including anonymous posting and the roughly one-kilometre coarsening applied to every dream location.',
    h1: 'Privacy Policy',
    body: ['How Hallune collects, uses, stores and deletes your data, and the choices you have over it.'],
  },
  {
    path: '/terms',
    chunk: 'src/pages/Terms.jsx',
    title: 'Terms of Service | Hallune',
    description:
      'The terms that apply when you use Hallune, including acceptable use, content ownership and account rules.',
    h1: 'Terms of Service',
    body: ['The agreement between you and Hallune when you use the app or the website.'],
  },
  {
    path: '/legal',
    chunk: 'src/pages/Legal.jsx',
    title: 'Legal — Privacy, Terms & Contact | Hallune',
    description:
      'Hallune legal information: privacy policy, terms of service, child safety standards, account deletion and how to contact us.',
    h1: 'Legal',
    body: ['Privacy policy, terms of service, child safety standards, account deletion, and how to get in touch.'],
  },
  {
    path: '/delete-account',
    chunk: 'src/pages/DeleteAccount.jsx',
    title: 'How to Delete Your Hallune Account & Data',
    description:
      'Step-by-step instructions to permanently delete your Hallune account and everything in it — dreams, images, messages and profile — from inside the app or by email.',
    h1: 'Delete your account',
    body: [
      'You can delete your Hallune account at any time from Settings, and everything in it is removed permanently: your dreams, their images, your messages and your profile.',
      'If you have lost access to your account, you can also request deletion by email.',
    ],
  },
  {
    path: '/child-safety',
    chunk: 'src/pages/ChildSafety.jsx',
    title: 'Child Safety Standards | Hallune',
    description:
      'Hallune stands against child sexual abuse and exploitation: how content is moderated, how to report a concern, and how reports are handled.',
    h1: 'Child safety standards',
    body: [
      'Hallune has zero tolerance for child sexual abuse and exploitation. Dreams and generated images are screened before they are published, and anyone can report a dream, a comment, a conversation or an account.',
      'Reports reach a human moderator, and confirmed violations result in removal and a permanent ban.',
    ],
  },
];

const shell = readFileSync(join(DIST, 'index.html'), 'utf8');
const BOOT = /<!-- boot -->[\s\S]*?<!-- \/boot -->/;
if (!BOOT.test(shell)) throw new Error('prerender: boot markers missing from dist/index.html');

// The SPA shell every non-prerendered URL is rewritten to (vercel.json). Written
// before the loop, because the loop overwrites dist/index.html with the home page.
writeFileSync(join(DIST, 'app.html'), shell, 'utf8');

// Vite's manifest maps each page to its chunk. Preloading a page's chunk (and
// what it imports) alongside the main bundle lets the app take over the frame
// without a second round trip; a page's stylesheet has to be there for the
// frame itself (the legal pages' look lives in their chunk's CSS).
const MANIFEST_DIR = join(DIST, '.vite');
const manifest = JSON.parse(readFileSync(join(MANIFEST_DIR, 'manifest.json'), 'utf8'));
// Returns null when the page's chunk can't be found — the caller then falls back
// to the splash, since a frame without its stylesheet would be unstyled.
function assetsFor(src) {
  const js = new Set(), css = new Set();
  if (!src) return { js: [], css: [] }; // lives in the main bundle
  // A page Rollup merged with code its siblings share (Privacy hosts the legal
  // pages' layout) is listed under the shared chunk's key, not its source path.
  const key = manifest[src] ? src
    : Object.keys(manifest).find((k) => manifest[k].isDynamicEntry && manifest[k].name === basename(src, '.jsx'));
  if (!key) return null;
  const walk = (k) => {
    const chunk = manifest[k];
    if (!chunk || chunk.isEntry || js.has(chunk.file)) return; // the entry is already in the page
    js.add(chunk.file);
    (chunk.css || []).forEach((f) => css.add(f));
    (chunk.imports || []).forEach(walk);
  };
  walk(key);
  return { js: [...js], css: [...css] };
}

// Each page's first screen, rendered from its real components through Vite so
// JSX and imports resolve exactly as in the app. Production mode keeps api.js
// off its dev-only `window.location` branch; storage reads come back empty, so
// pages render as a first-time visitor sees them. If anything here fails, the
// page falls back to the plain splash — a missing frame must never fail a deploy.
async function loadRenderer() {
  process.env.NODE_ENV = 'production';
  const blank = { getItem: () => null, setItem() {}, removeItem() {}, clear() {} };
  for (const key of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(globalThis, key, { value: blank, configurable: true, writable: true });
  }
  const { createServer } = await import('vite');
  const vite = await createServer({
    root: WEB, mode: 'production', logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false },
  });
  try {
    return { ...(await vite.ssrLoadModule('/src/staticFrames.jsx')), close: () => vite.close() };
  } catch (e) {
    await vite.close();
    throw e;
  }
}

let renderer = null;
try {
  renderer = await loadRenderer();
} catch (e) {
  console.warn('prerender: page frames unavailable, using the splash — ' + e.message);
}
const render = (path, opts) => {
  if (!renderer) return null;
  try {
    return renderer.renderFrame(path, opts);
  } catch (e) {
    console.warn('prerender: ' + path + (opts ? ' (member)' : '') + ' uses the splash — ' + e.message);
    return null;
  }
};
// `inert`: the frame is a picture of the page until the app takes over —
// nothing in it can be focused or typed into and then lost.
const frame = (kind, markup) => '<div class="frame" data-frame="' + kind + '" inert>' + markup + '</div>';

let written = 0, framed = 0;

for (const r of ROUTES) {
  const url = ORIGIN + (r.path === '/' ? '/' : r.path);
  let html = shell;

  // Per-route <title>. Without this, every URL claimed the same one.
  html = html.replace(/<title>[\s\S]*?<\/title>/, '<title>' + esc(r.title) + '</title>');

  // Per-route description and og:/twitter: text, replacing the site-wide defaults.
  const meta = [
    [/<meta name="description" content="[^"]*"\s*\/?>/, '<meta name="description" content="' + esc(r.description) + '" />'],
    [/<meta property="og:title" content="[^"]*"\s*\/?>/, '<meta property="og:title" content="' + esc(r.title) + '" />'],
    [/<meta property="og:description" content="[^"]*"\s*\/?>/, '<meta property="og:description" content="' + esc(r.description) + '" />'],
    [/<meta property="og:url" content="[^"]*"\s*\/?>/, '<meta property="og:url" content="' + esc(url) + '" />'],
    [/<meta name="twitter:title" content="[^"]*"\s*\/?>/, '<meta name="twitter:title" content="' + esc(r.title) + '" />'],
    [/<meta name="twitter:description" content="[^"]*"\s*\/?>/, '<meta name="twitter:description" content="' + esc(r.description) + '" />'],
  ];
  for (const [re, out] of meta) html = html.replace(re, out);

  // A canonical per route. index.html deliberately carries none, because a
  // single hard-coded canonical in an SPA shell would tell Google that every
  // route is the home page. Now each route has its own file, so each can
  // honestly point at itself.
  const assets = assetsFor(r.chunk);
  if (!assets) console.warn('prerender: no chunk for ' + r.chunk + ' — ' + r.path + ' uses the splash');
  const { js, css } = assets || { js: [], css: [] };
  const head =
    '    <link rel="canonical" href="' + esc(url) + '" />\n' +
    css.map((f) => '    <link rel="stylesheet" crossorigin href="/' + f + '" />\n').join('') +
    js.map((f) => '    <link rel="modulepreload" crossorigin href="/' + f + '" />\n').join('');
  html = html.replace('</head>', head + '  </head>');

  // Real copy for crawlers and for social scrapers, which never run JS.
  const copy =
    '<section class="boot-sr">' +
    '<h1>' + esc(r.h1) + '</h1>' +
    r.body.map((p) => '<p>' + esc(p) + '</p>').join('') +
    '<nav aria-label="Hallune"><a href="/">Home</a> <a href="/map">Dream World map</a> ' +
    '<a href="/register">Create account</a> <a href="/legal">Legal</a></nav>' +
    '</section>';

  // The page's first screen — a guest and a member version where they differ.
  const guest = assets && render(r.path);
  const member = guest && renderer.MEMBER_PAGES.includes(r.path) ? render(r.path, { member: true }) : null;
  if (guest) {
    const frames = member ? frame('guest', guest) + frame('member', member) : frame('any', guest);
    html = html.replace(BOOT, '<div class="nebula"></div>' + frames + copy);
    framed += 1;
  } else {
    html = html.replace(BOOT, (splash) => splash + copy);
  }

  const dir = r.path === '/' ? DIST : join(DIST, r.path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html, 'utf8');
  written += 1;
}

await renderer?.close();
// Only this script needs the manifest — don't publish it.
rmSync(MANIFEST_DIR, { recursive: true, force: true });

console.log('prerendered ' + written + ' routes (' + framed + ' with page frames) + app.html shell');
