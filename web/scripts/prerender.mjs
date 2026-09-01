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
 * canonical and Open Graph tags, plus genuine copy inside #root.
 *
 * Safe because main.jsx uses createRoot().render(), which CLEARS the container
 * rather than hydrating it. A visitor sees the app; a crawler or a social
 * scraper (which never runs JS) sees the copy. There is no hydration mismatch
 * to worry about — that would only apply to hydrateRoot().
 *
 * Vercel checks the filesystem before applying rewrites, so dist/map/index.html
 * wins over the catch-all for /map.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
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
    title: 'Sign In to Hallune — AI Dream Journal',
    description:
      'Sign in to your Hallune account to record a dream, browse the Dream Feed, and see your dream matches.',
    h1: 'Welcome back',
    body: ['Sign in to reach your dream journal, your matches and your messages.'],
  },
  {
    path: '/privacy',
    title: 'Privacy Policy | Hallune',
    description:
      'How Hallune handles your dreams, your account data and your location — including anonymous posting and the roughly one-kilometre coarsening applied to every dream location.',
    h1: 'Privacy Policy',
    body: ['How Hallune collects, uses, stores and deletes your data, and the choices you have over it.'],
  },
  {
    path: '/terms',
    title: 'Terms of Service | Hallune',
    description:
      'The terms that apply when you use Hallune, including acceptable use, content ownership and account rules.',
    h1: 'Terms of Service',
    body: ['The agreement between you and Hallune when you use the app or the website.'],
  },
  {
    path: '/legal',
    title: 'Legal — Privacy, Terms & Contact | Hallune',
    description:
      'Hallune legal information: privacy policy, terms of service, child safety standards, account deletion and how to contact us.',
    h1: 'Legal',
    body: ['Privacy policy, terms of service, child safety standards, account deletion, and how to get in touch.'],
  },
  {
    path: '/delete-account',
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
let written = 0;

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
  html = html.replace('</head>', '    <link rel="canonical" href="' + esc(url) + '" />\n  </head>');

  // Real copy for crawlers and for social scrapers, which never run JS.
  // createRoot() wipes this the instant React mounts, so no visitor sees it.
  const content =
    '<div id="root"><main>' +
    '<h1>' + esc(r.h1) + '</h1>' +
    r.body.map((p) => '<p>' + esc(p) + '</p>').join('') +
    '<nav aria-label="Hallune"><a href="/">Home</a> <a href="/map">Dream World map</a> ' +
    '<a href="/register">Create account</a> <a href="/legal">Legal</a></nav>' +
    '</main></div>';
  html = html.replace('<div id="root"></div>', content);

  const dir = r.path === '/' ? DIST : join(DIST, r.path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html, 'utf8');
  written += 1;
}

console.log('prerendered ' + written + ' routes');
