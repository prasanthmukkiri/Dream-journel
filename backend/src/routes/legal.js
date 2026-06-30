const express = require('express');
const router = express.Router();

const LAST_UPDATED = 'June 16, 2026';
const CONTACT = process.env.PRIVACY_CONTACT || 'privacy@echodream.app';

// Single source of truth for the policy content.
const POLICY = {
  appName: 'ECHO — Dream Social Network',
  lastUpdated: LAST_UPDATED,
  contact: CONTACT,
  sections: [
    {
      h: 'Who we are',
      p: ['ECHO ("we", "us") is a social app for recording, visualising, and sharing dreams. This policy explains what we collect, why, and your choices. By using ECHO you agree to this policy.'],
    },
    {
      h: 'Information we collect',
      list: [
        'Account: email address, username, and (optionally) full name and profile photo. If you sign in with Google, we receive your Google email and basic profile.',
        'Optional profile details you choose to add: date of birth, sex, country, height, weight, bio, and links.',
        'Your dreams: voice recordings, the text transcript of those recordings (or text you type), and the AI-generated image and video created from your dream.',
        'Activity: dreams you like, comment on, mark "dreamt this", listen to, follow relationships, and which dreams have been shown to you (so we don\'t repeat them).',
        'Technical: basic device/app information and logs needed to operate and secure the service.',
      ],
    },
    {
      h: 'How we use your information',
      list: [
        'Provide the core service: transcribe your voice, analyse your dream, and generate dream art/video.',
        'Personalise your "For You" feed and match you with people who had similar dreams.',
        'Show your dreams publicly only when you choose to post them; drafts stay private to you.',
        'Operate, secure, and improve the app (e.g., rate-limiting and abuse prevention).',
      ],
    },
    {
      h: 'AI processing & service providers',
      p: ['To deliver core features we share the necessary data with trusted processors. We do not sell your personal data.'],
      list: [
        'Groq — speech-to-text transcription and dream text analysis.',
        'Stability AI — dream image and video generation.',
        'Google (Gemini) — generates a numerical "embedding" of your dream text used for recommendations; Google Sign-In for optional login.',
        'Cloudinary — storage/delivery of your audio, images, and video.',
        'Neon (PostgreSQL) — primary database.',
        'Upstash (Redis) — temporary caching.',
      ],
    },
    {
      h: 'Public content',
      p: ['Dreams you post publicly (including their title, transcript, image/video, mood, and tags) are visible to other users and may appear in feeds, search, and recommendations. Do not include information you want to keep private in a public dream.'],
    },
    {
      h: 'Your choices & rights',
      list: [
        'Keep dreams private by saving them as drafts instead of posting.',
        'Delete any individual dream at any time (this also deletes its stored audio/image/video).',
        'Delete your entire account from Profile → Settings → Delete Account, which permanently removes your dreams, media, and account.',
        'Block or report other users and content from the dream menu.',
        `Request a copy of your data by emailing ${CONTACT}.`,
      ],
    },
    {
      h: 'Data retention',
      p: ['We keep your data until you delete it or close your account. When you delete a dream or your account, records are removed from our database immediately and associated media is purged from our CDN within 30 days.'],
    },
    {
      h: 'Children',
      p: ['ECHO is not intended for, and may not be used by, children under 13. We do not knowingly collect data from children under 13.'],
    },
    {
      h: 'Security',
      p: ['Passwords are hashed, traffic is encrypted in transit (HTTPS), and access tokens are signed. No method of transmission or storage is 100% secure, but we work to protect your information.'],
    },
    {
      h: 'Changes & contact',
      p: [`We may update this policy; material changes will be reflected by the "last updated" date. Questions or requests: ${CONTACT}.`],
    },
  ],
};

// Human-readable HTML page — this is the URL to give Google Play.
router.get('/privacy', (req, res) => {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const body = POLICY.sections.map(sec => {
    const ps = (sec.p || []).map(p => `<p>${esc(p)}</p>`).join('');
    const li = (sec.list || []).map(i => `<li>${esc(i)}</li>`).join('');
    const ul = li ? `<ul>${li}</ul>` : '';
    return `<h2>${esc(sec.h)}</h2>${ps}${ul}`;
  }).join('');

  const html = `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(POLICY.appName)} — Privacy Policy</title>
<style>
  :root { color-scheme: dark; }
  body { margin:0; background:#08070e; color:#e9e4ff; font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif; line-height:1.6; }
  .wrap { max-width:740px; margin:0 auto; padding:48px 22px 80px; }
  h1 { font-size:30px; margin:0 0 4px; color:#fff; }
  .sub { color:#8b8499; font-size:14px; margin-bottom:32px; }
  h2 { font-size:18px; margin:30px 0 8px; color:#c4b5fd; }
  p { margin:8px 0; color:#cfc9df; }
  ul { margin:8px 0; padding-left:20px; } li { margin:6px 0; color:#cfc9df; }
  a { color:#a855f7; }
  .rule { height:1px; background:rgba(255,255,255,0.1); margin:24px 0; }
</style></head>
<body><div class="wrap">
  <h1>Privacy Policy</h1>
  <div class="sub">${esc(POLICY.appName)} · Last updated ${esc(POLICY.lastUpdated)}</div>
  <div class="rule"></div>
  ${body}
</div></body></html>`;

  res.set('Content-Type', 'text/html; charset=utf-8').send(html);
});

// Machine-readable version (kept for the app / data-safety reference).
router.get('/privacy.json', (req, res) => res.json(POLICY));

module.exports = router;
