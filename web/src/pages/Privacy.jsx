import React from 'react';
import LegalLayout from '../components/LegalLayout.jsx';

// Last updated — bump whenever the policy text materially changes.
// TODO(owner): keep this in sync with the real publish date.
export const LEGAL_UPDATED = 'August 10, 2026';

export default function Privacy() {
  return (
    <LegalLayout eyebrow="Hallune" title="Privacy Policy" updated={LEGAL_UPDATED} current="privacy">
      <p>
        This policy explains what Hallune collects, how your dreams are processed, who we share data
        with, and the choices you have. Hallune is an AI dream journal published by{' '}
        <strong>Pravshi Technologies</strong>, an independent, remote-first software studio in India.
        We&rsquo;ve tried to write it plainly and to describe only what the product actually does.
      </p>

      {/* ── In short ─────────────────────────────────────────────────────────── */}
      <section className="legal-tldr" aria-label="Summary">
        <h2>In short</h2>
        <ul>
          <li>Hallune is an AI dream journal by Pravshi Technologies (India). One contact for everything: contact@pravshi.com.</li>
          <li>To turn a dream into an image, a meaning, and matches, we send your dream text to third-party AI providers (Groq, Stability AI, Google). Your dreams are <strong>not</strong> end-to-end encrypted.</li>
          <li>Dreams are public by default. You choose whether each dream is public, private, or posted anonymously.</li>
          <li>We do <strong>not</strong> sell your personal data.</li>
          <li>You can delete your account at any time — it permanently erases your dreams and media.</li>
          <li>You have rights under India&rsquo;s Digital Personal Data Protection Act, 2023. To use them, email contact@pravshi.com.</li>
        </ul>
      </section>

      {/* ── 1 ────────────────────────────────────────────────────────────────── */}
      <section className="legal-section" id="who-we-are">
        <h2><span className="legal-num">1</span>Who we are</h2>
        <p>
          Hallune (&ldquo;Hallune&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) is a product of{' '}
          <strong>Pravshi Technologies</strong>, an independent software studio based in India, which
          is the data fiduciary (controller) responsible for your personal data under this policy.
          It applies to the Hallune website at hallune.pravshi.com and the Hallune mobile apps.
        </p>
        <p>
          For any privacy question or request, contact us at{' '}
          <a href="mailto:contact@pravshi.com">contact@pravshi.com</a>.
        </p>
        {/* TODO(owner): confirm the exact registered legal entity name and a postal address
            for formal/legal notices, and add it here if a registered address exists. */}
      </section>

      {/* ── 2 ────────────────────────────────────────────────────────────────── */}
      <section className="legal-section" id="information-you-provide">
        <h2><span className="legal-num">2</span>Information you provide</h2>
        <h3>Account</h3>
        <ul>
          <li>Your <strong>email address</strong>, a <strong>username</strong>, and a <strong>password</strong> (stored only as a salted hash — we never store it in plain text).</li>
          <li>Profile details you enter during setup: <strong>full name</strong>, <strong>date of birth</strong>, <strong>sex</strong>, and <strong>country</strong>, and an optional <strong>profile photo</strong>.</li>
          <li>If you sign in with Google, we receive your <strong>name, email address, and Google profile picture</strong> (see &ldquo;Google Sign-In&rdquo; below). We do not receive any other Google data.</li>
        </ul>
        {/* TODO(owner): SMS/phone sign-in is disabled at launch (no SMS provider). If/when phone
            verification is enabled, disclose the phone number + the SMS provider here. */}
        <h3>Your dreams</h3>
        <ul>
          <li>The <strong>dream you record</strong> — as text you type and/or a <strong>voice recording</strong>, and the <strong>text transcript</strong> of it.</li>
          <li>The AI outputs derived from it: a generated <strong>image</strong> (and, if made, a short video), a <strong>title</strong>, a <strong>mood</strong>, and <strong>symbols, emotions, and themes</strong>.</li>
          <li>Comments, and content you post, save, or send in direct messages.</li>
        </ul>
        {/* TODO(owner): confirm HOW voice is turned into text. No server-side transcription
            provider exists in the codebase, which suggests it is done on-device (or the text is
            typed). Confirm and, if a provider is used, disclose it as a sub-processor below. */}
        <h3>Support</h3>
        <p>Messages, bug reports, and feedback you send us, including any details you choose to include.</p>
      </section>

      {/* ── 3 ────────────────────────────────────────────────────────────────── */}
      <section className="legal-section" id="information-collected-automatically">
        <h2><span className="legal-num">3</span>Information we collect automatically</h2>
        <ul>
          <li><strong>Usage &amp; interactions:</strong> dreams you view, like, comment on, save, or match with; who you follow; and which content has been shown to you.</li>
          <li><strong>Device &amp; notifications:</strong> basic device and app information, and a push-notification token if you enable notifications.</li>
          <li><strong>Location (optional):</strong> if you grant permission, a location is stored so your dream can appear on the world map. You can decline — dreams without a location work normally — and you can revoke the permission anytime in your device settings.</li>
          {/* TODO(owner): confirm whether the stored location is precise GPS or coarsened
              (e.g., city-level), and state the precision here honestly. */}
          <li><strong>Log &amp; diagnostic data:</strong> IP address and error/crash reports, used to operate, secure, and debug the service (crash reports are processed by Sentry — see below).</li>
        </ul>
      </section>

      {/* ── 4 ────────────────────────────────────────────────────────────────── */}
      <section className="legal-section" id="ai-processing">
        <h2><span className="legal-num">4</span>How your dreams are processed by AI</h2>
        <p>
          Turning a dream into an image, a meaning, and matches requires sending your dream content to
          third-party AI services. We want to be clear about this:
        </p>
        <ul>
          <li><strong>Groq</strong> — receives your dream text to produce the analysis (symbols, themes, mood, title) and to run automated safety checks on your text and generated image. Processed on servers outside India (United States).</li>
          <li><strong>Stability AI</strong> — receives a prompt based on your dream to generate the dream image (and any video). Processed outside India (United States).</li>
          <li><strong>Google (Gemini)</strong> — receives your dream text to create a numerical &ldquo;embedding&rdquo; that we use to find similar dreams and personalise your feed.</li>
        </ul>
        <p>
          Your dream content is <strong>not end-to-end encrypted</strong>. It is stored in a form our
          systems can read, and it is sent to the providers above as part of normal processing.
          <strong> We do not train our own AI models on your dreams.</strong>
        </p>
        {/* TODO(owner): before publishing, review and (ideally) link each provider's data-processing
            terms and confirm their retention / model-training practices for API data — Groq, Stability
            AI, and Google. Do NOT assert "providers never retain or train on your data" until verified. */}
        <p className="legal-note">
          AI output can be inaccurate or unexpected and should not be relied on as fact or as advice.
        </p>
      </section>

      {/* ── 5 ────────────────────────────────────────────────────────────────── */}
      <section className="legal-section" id="how-we-use">
        <h2><span className="legal-num">5</span>How we use your information</h2>
        <ul>
          <li>To provide the core experience — analyse your dream and generate its image, meaning, and matches.</li>
          <li>To personalise your feed and connect you with people who dreamt something similar.</li>
          <li>To run social features: profiles, following, comments, and messages.</li>
          <li>To keep Hallune safe — moderation, safety checks, spam/abuse prevention, and handling blocks and reports.</li>
          <li>To process coin purchases and maintain your balance.</li>
          <li>To communicate with you — notifications you enable, and support or important service messages.</li>
          <li>To secure, debug, and improve the service, and to meet legal obligations.</li>
        </ul>
      </section>

      {/* ── 6 ────────────────────────────────────────────────────────────────── */}
      <section className="legal-section" id="google-sign-in">
        <h2><span className="legal-num">6</span>Google Sign-In</h2>
        <p>
          If you choose to sign in with Google, we request only your basic Google profile using the
          standard <strong>openid</strong>, <strong>email</strong>, and <strong>profile</strong>{' '}
          scopes. From that we receive your <strong>name</strong>, <strong>email address</strong>, and{' '}
          <strong>profile picture</strong>, which we use solely to create or sign in to your Hallune
          account and to set your avatar.
        </p>
        <p>
          We do <strong>not</strong> request or access any restricted or sensitive Google data —
          no Gmail, Google Drive, contacts, calendar, or similar. Because of that, Hallune&rsquo;s use
          of Google data is limited to authentication and does not involve any restricted API scopes.
        </p>
      </section>

      {/* ── 7 ────────────────────────────────────────────────────────────────── */}
      <section className="legal-section" id="sub-processors">
        <h2><span className="legal-num">7</span>Who we share data with</h2>
        <p>We do <strong>not</strong> sell your personal data. We share the minimum necessary with trusted providers who process it on our behalf:</p>
        <ul>
          <li><strong>Groq</strong> — AI dream analysis and safety moderation.</li>
          <li><strong>Stability AI</strong> — dream image and video generation.</li>
          <li><strong>Google</strong> — Google Sign-In, and Gemini text embeddings for matching.</li>
          <li><strong>Cloudinary</strong> — hosting and delivery of your images, audio, and video.</li>
          <li><strong>Neon</strong> — our PostgreSQL database (account and dream records).</li>
          <li><strong>Upstash</strong> — temporary cache, one-time codes, and rate-limiting.</li>
          <li><strong>Vercel</strong> (website hosting), <strong>Railway</strong> (API hosting), and <strong>Cloudflare</strong> (security and content delivery).</li>
          <li><strong>Resend</strong> — transactional email such as verification and password-reset codes.</li>
          <li><strong>Firebase Cloud Messaging</strong> and web push — delivery of notifications you enable.</li>
          <li><strong>Sentry</strong> — crash and error diagnostics.</li>
          <li><strong>Razorpay</strong> (web) and <strong>Google Play Billing</strong> (Android) — payment processing for coin purchases. We receive a transaction reference, not your card or bank details.</li>
        </ul>
        <p>We may also disclose information to comply with law or lawful requests, to protect the rights and safety of Hallune, our users, or the public, or as part of a merger, acquisition, or sale of assets (subject to this policy).</p>
      </section>

      {/* ── 8 ────────────────────────────────────────────────────────────────── */}
      <section className="legal-section" id="sharing-with-users">
        <h2><span className="legal-num">8</span>What other users can see</h2>
        <ul>
          <li>A dream you post <strong>publicly</strong> — its title, text, image/video, mood, and symbols — is visible to others and can appear in the feed, search, the world map, matches, and recommendations. Dreams are <strong>public by default</strong>; you can set a dream <strong>private</strong> so only you can see it.</li>
          <li>An <strong>anonymous</strong> post hides your username and avatar from other users. Note that anonymity is from other users — our systems and staff can still associate content with an account where necessary (see below).</li>
        </ul>
      </section>

      {/* ── 9 ────────────────────────────────────────────────────────────────── */}
      <section className="legal-section" id="staff-access">
        <h2><span className="legal-num">9</span>Staff access</h2>
        <p>
          Our team can access account and dream data where reasonably necessary to operate Hallune —
          for example to provide support, moderate content, investigate safety or abuse, or comply
          with the law. We limit this to what is needed. This means your dreams, including anonymous
          ones, are not private <em>from us</em> in the way that end-to-end encrypted data would be.
        </p>
      </section>

      {/* ── 10 ───────────────────────────────────────────────────────────────── */}
      <section className="legal-section" id="international">
        <h2><span className="legal-num">10</span>Where your data is processed</h2>
        <p>
          Several of the providers above operate outside India, largely in the United States. By using
          Hallune you understand that your information may be processed and stored in countries other
          than your own, which may have different data-protection laws. We rely on our providers&rsquo;
          contractual and technical safeguards for these transfers.
        </p>
      </section>

      {/* ── 11 ───────────────────────────────────────────────────────────────── */}
      <section className="legal-section" id="retention">
        <h2><span className="legal-num">11</span>How long we keep your data</h2>
        <p>
          We keep your information for as long as your account is active. When you delete a dream, it
          and its media are removed. When you delete your account, your account, dreams, comments, and
          associated media are permanently erased (see next section).
        </p>
        {/* TODO(owner): confirm residual retention windows and state a concrete maximum here —
            e.g., encrypted database backups at Neon, media at Cloudinary, and diagnostic logs at
            Sentry may persist for a limited period after deletion. Give the real number(s). */}
        <p className="legal-note">Limited copies may persist briefly in encrypted backups or logs, or where retention is required by law.</p>
      </section>

      {/* ── 12 ───────────────────────────────────────────────────────────────── */}
      <section className="legal-section" id="deletion">
        <h2><span className="legal-num">12</span>Deleting your account</h2>
        <p>
          You can delete your account at any time. On the web, go to{' '}
          <strong>Settings → Delete Account → Delete forever</strong>; the app has the same option in
          Settings. Deletion is <strong>immediate and permanent</strong>: it removes your account and
          profile, your dreams and their images, audio, and video, your comments, and your votes.
        </p>
        <p>
          If you can&rsquo;t access your account, email{' '}
          <a href="mailto:contact@pravshi.com">contact@pravshi.com</a> and we will delete it for you.
        </p>
        {/* TODO(owner): if you commit to a turnaround for email-based deletion requests (e.g., "within
            30 days"), state it here. */}
      </section>

      {/* ── 13 ───────────────────────────────────────────────────────────────── */}
      <section className="legal-section" id="your-rights">
        <h2><span className="legal-num">13</span>Your rights (India&rsquo;s DPDP Act, 2023)</h2>
        <p>If you are in India, the Digital Personal Data Protection Act, 2023 gives you the right to:</p>
        <ul>
          <li><strong>Access</strong> a summary of the personal data we process about you.</li>
          <li><strong>Correct or update</strong> your data — you can edit most of it in your profile, or ask us.</li>
          <li><strong>Erase</strong> your data — by deleting your account, or by asking us.</li>
          <li><strong>Nominate</strong> another person to exercise your rights if you die or become incapacitated.</li>
          <li><strong>Grievance redressal</strong> — raise a concern and have it addressed.</li>
        </ul>
        <p>
          To exercise any of these, contact us at{' '}
          <a href="mailto:contact@pravshi.com">contact@pravshi.com</a>. If you are not satisfied, you
          may complain to the Data Protection Board of India.
        </p>
        {/* TODO(owner): the DPDP Act requires publishing a Grievance Officer / point of contact.
            Name the person or role responsible and their contact here (may be contact@pravshi.com). */}
      </section>

      {/* ── 14 ───────────────────────────────────────────────────────────────── */}
      <section className="legal-section" id="security">
        <h2><span className="legal-num">14</span>Security</h2>
        <p>
          We protect your data with measures including hashed passwords, encryption of traffic in
          transit (HTTPS/TLS), and short-lived, signed access tokens. As noted above, your dream
          content is not end-to-end encrypted. No method of storage or transmission is perfectly
          secure, but we work to protect your information and to fix issues quickly.
        </p>
      </section>

      {/* ── 15 ───────────────────────────────────────────────────────────────── */}
      <section className="legal-section" id="children">
        <h2><span className="legal-num">15</span>Children</h2>
        <p>
          You must be at least <strong>18 years old</strong> to use Hallune. We do not knowingly
          collect personal data from anyone under 18. If you believe someone under 18 has created an
          account, contact us and we will remove it.
        </p>
        {/* TODO(owner): DECIDE + ENFORCE the minimum age. There is currently NO age check in the
            signup code. Under the DPDP Act, anyone under 18 is a "child" and processing their data
            requires verifiable parental consent, which Hallune does not implement — so 18+ is the
            safest stance. If you keep 18+, add an age gate to registration; if you choose a lower
            age, you must build a parental-consent flow. */}
      </section>

      {/* ── 16 ───────────────────────────────────────────────────────────────── */}
      <section className="legal-section" id="changes">
        <h2><span className="legal-num">16</span>Changes to this policy</h2>
        <p>
          We may update this policy from time to time. When we make material changes we will update
          the &ldquo;Last updated&rdquo; date above and, where appropriate, notify you in the app.
          Continuing to use Hallune after a change means you accept the updated policy.
        </p>
      </section>

      {/* ── 17 ───────────────────────────────────────────────────────────────── */}
      <section className="legal-section" id="contact">
        <h2><span className="legal-num">17</span>Contact us</h2>
        <p>
          Questions or requests about this policy or your data:{' '}
          <a href="mailto:contact@pravshi.com">contact@pravshi.com</a> — Pravshi Technologies, India.
        </p>
      </section>
    </LegalLayout>
  );
}
