const express = require('express');
const router = express.Router();

const LAST_UPDATED = 'July 12, 2026';
const CONTACT = process.env.PRIVACY_CONTACT || 'privacy@echodream.app';
const APP_NAME = 'Hallune';

// ── Privacy Policy content (single source of truth) ─────────────────────────
const POLICY = {
  appName: APP_NAME,
  lastUpdated: LAST_UPDATED,
  contact: CONTACT,
  intro: `This Privacy Policy explains how ${APP_NAME} ("Hallune", "we", "us", or "our") collects, uses, shares, and protects your information when you use the Hallune mobile application and related services (the "Service"). By creating an account or using Hallune, you agree to the practices described here. If you do not agree, please do not use the Service.`,
  sections: [
    {
      h: 'Who we are',
      p: [
        `${APP_NAME} is a social application for recording, visualising with AI, and sharing dreams, and for connecting with people who dream similar things. This policy applies to all users of the Hallune app and website.`,
      ],
    },
    {
      h: 'Information we collect',
      p: ['We collect information you provide, information generated as you use Hallune, and information collected automatically.'],
      subs: [
        {
          t: 'Information you provide',
          list: [
            'Account information: your email address and username, and a password (stored only in hashed form). If you sign in with Google, we receive your Google email and basic profile information.',
            'Profile details (optional): full name, profile photo, date of birth, sex, country, height, weight, bio, and links.',
            'Content you create: dream voice recordings, transcripts of those recordings or text you type, AI-generated images and videos of your dreams, titles, moods, symbols, comments, and direct messages.',
            'Support & feedback: bug reports, feature requests, ratings, and any information (including your email and device details) you include when contacting us.',
          ],
        },
        {
          t: 'Information collected automatically',
          list: [
            'Device & app information: device model, operating system and version, app version, language, and time zone.',
            'Location (optional): with your permission, approximate or precise location used to place your dream on the world map and to connect you with nearby dreamers. You can turn this off at any time in your device settings.',
            'Usage & interactions: dreams you post, view, like, comment on, share, save, or "dreamt this", follow relationships, dream matches, blocks/reports, and which content has been shown to you.',
            'Notifications: a device push token so we can deliver notifications you have enabled.',
            'Log & diagnostic data: IP address, crash reports, and event logs used to operate, secure, and troubleshoot the Service.',
          ],
        },
        {
          t: 'Payment information',
          list: [
            'When you purchase coins, payments are processed by the app store (Google Play / Apple) or by our payment provider (Razorpay). We receive confirmation and a transaction reference but do not collect or store your full card or banking details.',
          ],
        },
      ],
    },
    {
      h: 'How we use your information',
      list: [
        'Provide the core service: transcribe your voice, analyse your dream, and generate dream imagery and video.',
        'Personalise your experience: build your "For You" feed, surface trending dreams, and match you with people who had similar dreams.',
        'Enable social features: profiles, following, comments, dream matches, and direct messages, including message requests.',
        'Keep Hallune safe: detect spam and abuse, moderate content (including AI-assisted checks on text and generated images), enforce our Terms, and handle blocks and reports.',
        'Process transactions: fulfil coin purchases and maintain your balance and history.',
        'Communicate with you: send notifications you enable, respond to support requests, and share important service or security updates.',
        'Improve the Service: understand how features are used and fix problems.',
        'Comply with law: meet legal obligations and enforce our rights.',
      ],
    },
    {
      h: 'AI and automated processing',
      p: [
        'Hallune uses artificial intelligence to power its core features. When you create a dream, your recording or text is processed to produce a transcript, an analysis (symbols, mood, themes), a numerical "embedding" used for recommendations and matching, and AI-generated visuals. Generated images are automatically screened for safety before they can be posted publicly. AI output may be imperfect or unexpected and should not be relied upon as fact.',
      ],
    },
    {
      h: 'How we share your information',
      p: ['We do not sell your personal information. We share it only in the limited circumstances below.'],
      subs: [
        {
          t: 'With service providers',
          p: ['We share the minimum data necessary with trusted providers who process it on our behalf:'],
          list: [
            'Cloudinary — hosting and delivery of your audio, images, and video.',
            'Google (Gemini) — text embeddings for recommendations, and Google Sign-In for optional login.',
            'Groq — speech-to-text transcription, dream analysis, and AI content-safety checks.',
            'Stability AI — dream image and video generation.',
            'Firebase Cloud Messaging (Google) — delivery of push notifications.',
            'Sentry — crash and error diagnostics.',
            'Razorpay and the app stores (Google Play / Apple) — payment processing.',
            'Resend — transactional email (e.g., verification and password reset).',
            'Twilio — SMS one-time passcodes, where phone verification is enabled.',
            'Neon (PostgreSQL) and Upstash (Redis) — database and temporary caching.',
          ],
        },
        {
          t: 'With other users',
          list: [
            'Dreams you post publicly — including title, transcript, image/video, mood, and symbols — are visible to other users and may appear in feeds, search, the world map, and recommendations.',
            'Anonymous posts and comments never reveal your username, avatar, or identity to other users.',
            'Your profile information is visible according to your privacy settings.',
          ],
        },
        {
          t: 'For legal and safety reasons',
          list: [
            'To comply with law, respond to lawful requests, or protect the rights, safety, and property of Hallune, our users, or the public.',
          ],
        },
        {
          t: 'Business transfers',
          list: [
            'If Hallune is involved in a merger, acquisition, or sale of assets, your information may be transferred as part of that transaction, subject to this policy.',
          ],
        },
      ],
    },
    {
      h: 'Your choices and rights',
      p: ['You have control over your information:'],
      list: [
        'Privacy settings: control your public profile, whether your dreams appear in the feed, whether you can be matched, and your notification preferences in Settings.',
        'Keep dreams private: save a dream privately instead of posting it publicly.',
        'Block and report: block or report other users and content from a chat or a dream.',
        'Delete content: delete any individual dream, message, or your comments at any time.',
        'Delete your account: from Settings → Help & Support → Delete Account. This permanently removes your dreams, messages, and account data.',
        `Access your data: request a copy of your personal data by emailing ${CONTACT}.`,
        'Location & notifications: manage or revoke these permissions in your device settings at any time.',
      ],
    },
    {
      h: 'Your regional rights',
      p: [
        'Depending on where you live, you may have additional rights. If you are in the European Economic Area or the UK, you have rights to access, correct, delete, restrict, or object to the processing of your personal data, and to data portability. If you are a California resident, you have rights to know, delete, and correct your personal information and to not be discriminated against for exercising them; we do not sell or "share" personal information as those terms are defined under California law.',
        `To exercise any of these rights, contact us at ${CONTACT}. You also have the right to lodge a complaint with your local data protection authority.`,
      ],
    },
    {
      h: 'Data retention',
      p: [
        'We keep your information for as long as your account is active or as needed to provide the Service. When you delete a dream, message, or your account, the records are removed from our active database promptly, and associated media is purged from our storage/CDN within 30 days. Some information may persist for a limited time in backups or where retention is required by law.',
      ],
    },
    {
      h: 'Security',
      p: [
        'We protect your information using industry-standard measures: passwords are hashed, data is encrypted in transit (HTTPS/TLS), access tokens are signed and short-lived, and sensitive credentials are stored securely on your device. No method of transmission or storage is completely secure, but we work continuously to safeguard your information.',
      ],
    },
    {
      h: 'International data transfers',
      p: [
        'Hallune operates globally and uses service providers located in various countries. Your information may be processed and stored in countries other than your own, which may have different data-protection laws. Where required, we rely on appropriate safeguards for such transfers.',
      ],
    },
    {
      h: "Children's privacy",
      p: [
        'Hallune is not directed to children under 13 (or the minimum age required in your country), and we do not knowingly collect personal information from them. If you believe a child has provided us information, contact us and we will delete it.',
      ],
    },
    {
      h: 'Changes to this policy',
      p: [
        'We may update this Privacy Policy from time to time. When we make material changes, we will update the "Last updated" date and, where appropriate, notify you in the app. Your continued use of Hallune after changes take effect means you accept the updated policy.',
      ],
    },
    {
      h: 'Contact us',
      p: [
        `If you have questions or requests regarding this Privacy Policy or your data, contact us at ${CONTACT}.`,
      ],
    },
  ],
};

// ── Terms of Service content ────────────────────────────────────────────────
const TERMS = {
  appName: APP_NAME,
  lastUpdated: LAST_UPDATED,
  intro: `These Terms of Service ("Terms") govern your use of the ${APP_NAME} app and services. By creating an account or using Hallune, you agree to these Terms and to our Privacy Policy.`,
  sections: [
    { h: 'Acceptance of terms', p: ['By creating an account or using Hallune you agree to these Terms and our Privacy Policy. If you do not agree, do not use the Service.'] },
    { h: 'Eligibility', p: ['You must be at least 13 years old, or the minimum age required in your country, to use Hallune. You are responsible for keeping your account credentials secure and for all activity on your account.'] },
    { h: 'Your content', p: ['You retain ownership of the dreams, comments, media, and messages you create. By posting content publicly you grant Hallune a non-exclusive, worldwide licence to host, store, reproduce, display, and distribute that content for the purpose of operating and promoting the Service. You are responsible for the content you share.'] },
    { h: 'AI-generated content', p: ['Dream visuals are generated by AI from your description. AI output may be imperfect, inaccurate, or unexpected. Do not rely on it as fact, and do not submit prompts intended to produce harmful, illegal, or infringing content.'] },
    { h: 'Acceptable use', p: ['You agree not to:'], list: [
      'Harass, threaten, bully, or target individuals, or post hate speech.',
      'Post sexual content involving minors, or non-consensual or explicit sexual content.',
      'Post content that is illegal, infringing, or violates others’ rights.',
      'Spam, scam, impersonate others, or attempt to disrupt, overload, or reverse-engineer the Service.',
      'Circumvent moderation, blocking, safety, or rate-limiting systems.',
    ] },
    { h: 'Coins and purchases', p: ['Coins are a virtual currency used for AI generation and other features. Coins have no cash value and are non-transferable. Purchases are processed by the app stores or our payment provider and are final and non-refundable except where required by law or platform policy. Prices and coin costs may change.'] },
    { h: 'Moderation & enforcement', p: ['We may remove content and suspend or terminate accounts that violate these Terms or harm the community. Blocking and reporting tools are available and reviewed by our team.'] },
    { h: 'Termination', p: ['You may stop using Hallune and delete your account at any time from Settings → Help & Support → Delete Account, which permanently removes your data. We may suspend or terminate access for violations of these Terms.'] },
    { h: 'Disclaimers', p: ['The Service is provided "as is" and "as available" without warranties of any kind, whether express or implied, including fitness for a particular purpose and non-infringement.'] },
    { h: 'Limitation of liability', p: ['To the maximum extent permitted by law, Hallune and its providers will not be liable for any indirect, incidental, special, consequential, or punitive damages, or any loss of data, arising from your use of the Service.'] },
    { h: 'Changes to these terms', p: ['We may update these Terms from time to time. Material changes will be reflected by the "Last updated" date and, where appropriate, notified in the app. Continued use after changes means you accept them.'] },
    { h: 'Contact', p: [`Questions about these Terms: ${CONTACT}.`] },
  ],
};

// ── Shared polished HTML renderer (Instagram/Snapchat-style legal page) ──────
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

function renderList(items) {
  return `<ul>${(items || []).map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
}
function renderBlock(sec) {
  let html = '';
  if (sec.p) html += sec.p.map((p) => `<p>${esc(p)}</p>`).join('');
  if (sec.list) html += renderList(sec.list);
  if (sec.subs) {
    html += sec.subs.map((sub) => {
      let s = `<h3>${esc(sub.t)}</h3>`;
      if (sub.p) s += sub.p.map((p) => `<p>${esc(p)}</p>`).join('');
      if (sub.list) s += renderList(sub.list);
      return s;
    }).join('');
  }
  return html;
}

function renderLegalPage(kind, doc) {
  const toc = doc.sections.map((sec, i) => {
    const id = slug(sec.h);
    return `<li><a href="#${id}"><span class="tn">${i + 1}</span>${esc(sec.h)}</a></li>`;
  }).join('');
  const body = doc.sections.map((sec, i) => {
    const id = slug(sec.h);
    return `<section id="${id}"><h2><span class="num">${i + 1}</span>${esc(sec.h)}</h2>${renderBlock(sec)}</section>`;
  }).join('');

  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="index,follow">
<title>${esc(doc.appName)} — ${esc(kind)}</title>
<style>
  :root { color-scheme: dark; --bg:#08070e; --panel:#100c1c; --line:rgba(255,255,255,0.08); --txt:#e9e4ff; --dim:#a79fc0; --muted:#6f6890; --accent:#a855f7; --accent2:#22d3ee; }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body { margin:0; background:var(--bg); color:var(--txt); font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif; line-height:1.65; -webkit-font-smoothing:antialiased; }
  .top { background:linear-gradient(180deg,#15032b, #0b0518 70%, transparent); border-bottom:1px solid var(--line); }
  .wrap { max-width:780px; margin:0 auto; padding:0 22px; }
  header { padding:54px 0 30px; }
  .brand { font-size:13px; letter-spacing:4px; font-weight:800; color:var(--accent2); text-transform:uppercase; }
  h1 { font-size:clamp(28px,6vw,40px); margin:10px 0 6px; color:#fff; letter-spacing:-0.5px; }
  .eff { color:var(--muted); font-size:14px; }
  .intro { color:var(--dim); font-size:16px; margin:20px 0 0; max-width:66ch; }
  main { padding:34px 0 90px; }
  .toc { background:var(--panel); border:1px solid var(--line); border-radius:16px; padding:18px 20px; margin-bottom:40px; }
  .toc h4 { margin:0 0 12px; font-size:12px; letter-spacing:2px; text-transform:uppercase; color:var(--muted); }
  .toc ol { list-style:none; margin:0; padding:0; columns:2; column-gap:28px; }
  @media (max-width:560px){ .toc ol{ columns:1; } }
  .toc li { margin:0 0 9px; break-inside:avoid; }
  .toc a { color:var(--dim); text-decoration:none; font-size:14.5px; display:flex; gap:9px; align-items:baseline; }
  .toc a:hover { color:#fff; }
  .tn { color:var(--accent); font-weight:800; font-variant-numeric:tabular-nums; min-width:16px; }
  section { padding:12px 0 6px; scroll-margin-top:16px; }
  h2 { font-size:21px; margin:26px 0 12px; color:#fff; display:flex; gap:12px; align-items:baseline; }
  .num { color:var(--accent); font-weight:800; font-size:16px; font-variant-numeric:tabular-nums; }
  h3 { font-size:15px; margin:20px 0 6px; color:var(--accent); font-weight:700; }
  p { margin:10px 0; color:var(--dim); }
  ul { margin:10px 0; padding-left:20px; }
  li { margin:7px 0; color:var(--dim); }
  a { color:var(--accent); }
  .foot { border-top:1px solid var(--line); color:var(--muted); font-size:13px; padding:26px 0 60px; text-align:center; }
</style></head>
<body>
  <div class="top"><div class="wrap"><header>
    <div class="brand">${esc(doc.appName)}</div>
    <h1>${esc(kind)}</h1>
    <div class="eff">Last updated · ${esc(doc.lastUpdated)}</div>
    ${doc.intro ? `<p class="intro">${esc(doc.intro)}</p>` : ''}
  </header></div></div>
  <div class="wrap"><main>
    <nav class="toc"><h4>Contents</h4><ol>${toc}</ol></nav>
    ${body}
    <div class="foot">© ${new Date().getFullYear()} ${esc(doc.appName)}. All rights reserved.</div>
  </main></div>
</body></html>`;
}

// ── Routes ──────────────────────────────────────────────────────────────────
router.get('/privacy', (req, res) => {
  res.set('Content-Type', 'text/html; charset=utf-8').send(renderLegalPage('Privacy Policy', POLICY));
});
router.get('/privacy.json', (req, res) => res.json(POLICY));
router.get('/terms', (req, res) => {
  res.set('Content-Type', 'text/html; charset=utf-8').send(renderLegalPage('Terms of Service', TERMS));
});

module.exports = router;
