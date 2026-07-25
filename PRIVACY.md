# Hallune — Privacy Policy

_Last updated: June 16, 2026_

Hallune ("we", "us") is a social app for recording, visualising, and sharing dreams.
This policy explains what we collect, why, and your choices. By using Hallune you
agree to this policy.

> A hosted, always-current version of this policy is served at
> `https://<your-domain>/api/legal/privacy` — use that URL in the Play Console.
> Replace `<your-domain>` with your deployed backend host.

## Information we collect
- **Account:** email address, username, and (optionally) full name and profile photo. If you sign in with Google, we receive your Google email and basic profile.
- **Optional profile:** date of birth, sex, country, height, weight, bio, links.
- **Your dreams:** voice recordings, the transcript of those recordings (or text you type), and the AI-generated image and video created from your dream.
- **Activity:** likes, comments, "dreamt this" reactions, listens, follows, and which dreams have been shown to you (so feeds don't repeat them).
- **Technical:** basic device/app information and logs needed to operate and secure the service.

## How we use your information
- Provide the core service: transcribe your voice, analyse your dream, generate dream art/video.
- Personalise your "For You" feed and match you with people who had similar dreams.
- Show your dreams publicly **only** when you choose to post them; drafts stay private.
- Operate, secure, and improve the app (rate-limiting, abuse prevention).

## AI processing & service providers
We share only the data necessary to deliver features. **We do not sell your personal data.**
- **Groq** — speech-to-text transcription and dream text analysis.
- **Stability AI** — dream image and video generation.
- **Google (Gemini)** — text "embeddings" for recommendations; Google Sign-In for optional login.
- **Cloudinary** — storage/delivery of audio, images, video.
- **Neon (PostgreSQL)** — primary database.
- **Upstash (Redis)** — temporary caching.

## Public content
Dreams you post publicly (title, transcript, image/video, mood, tags) are visible to
other users and may appear in feeds, search, and recommendations. Don't include
anything you want kept private in a public dream.

## Your choices & rights
- Keep dreams private by saving them as drafts.
- Delete any dream at any time (also deletes its stored audio/image/video).
- Delete your entire account: **Profile → Settings → Delete Account** (permanent).
- Block or report other users/content from the dream menu.
- Request a copy of your data by emailing the address below.

## Data retention
We keep your data until you delete it or close your account. Deleted records are
removed from our database immediately; associated media is purged from our CDN
within 30 days.

## Children
Hallune is not intended for children under 13, and we do not knowingly collect their data.

## Security
Passwords are hashed, traffic is encrypted in transit (HTTPS), and access tokens are
signed. No system is 100% secure, but we work to protect your information.

## Contact
Questions or data requests: **privacy@echodream.app**
