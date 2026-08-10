import React from 'react';
import LegalLayout from '../components/LegalLayout.jsx';
import { LEGAL_UPDATED } from './Privacy.jsx';

export default function Terms() {
  return (
    <LegalLayout eyebrow="Hallune" title="Terms of Service" updated={LEGAL_UPDATED} current="terms">
      <p>
        These Terms govern your use of Hallune, an AI dream journal published by{' '}
        <strong>Pravshi Technologies</strong> (India). By creating an account or using Hallune, you
        agree to these Terms and to our <a href="/privacy">Privacy Policy</a>. If you don&rsquo;t
        agree, please don&rsquo;t use the service.
      </p>

      <section className="legal-section" id="eligibility">
        <h2><span className="legal-num">1</span>Who can use Hallune</h2>
        <p>
          You must be at least <strong>18 years old</strong> to use Hallune. You&rsquo;re responsible
          for keeping your login credentials secure and for activity that happens under your account.
        </p>
        {/* TODO(owner): keep this age in sync with the Privacy Policy's Children section, and enforce
            it in registration (there is currently no age check in the signup code). */}
      </section>

      <section className="legal-section" id="your-content">
        <h2><span className="legal-num">2</span>Your content and who owns it</h2>
        <p>
          <strong>You keep ownership of the dreams, text, media, comments, and messages you create.</strong>{' '}
          By posting content publicly, you grant Hallune a non-exclusive, worldwide, royalty-free
          licence to host, store, reproduce, display, and distribute that content for the purpose of
          operating, improving, and promoting the service. This licence ends when you delete the
          content or your account, except for copies retained briefly in backups or required by law.
        </p>
        <p>You are responsible for the content you share and confirm you have the right to share it.</p>
      </section>

      <section className="legal-section" id="ai-content">
        <h2><span className="legal-num">3</span>AI-generated content</h2>
        <p>
          Hallune uses AI to analyse your dream and generate images and other output from your
          description. That output can be inaccurate, unexpected, or unintended, and should not be
          relied on as fact or advice. Don&rsquo;t submit prompts intended to produce illegal,
          harmful, or infringing content.
        </p>
      </section>

      <section className="legal-section" id="acceptable-use">
        <h2><span className="legal-num">4</span>Acceptable use</h2>
        <p>You agree not to:</p>
        <ul>
          <li>Harass, threaten, bully, or target people, or post hate speech.</li>
          <li>Post sexual content involving minors, or non-consensual or explicit sexual content.</li>
          <li>Post content that is illegal, infringing, or violates others&rsquo; rights.</li>
          <li>Spam, scam, impersonate others, or mislead people.</li>
          <li>Attempt to disrupt, overload, reverse-engineer, or gain unauthorised access to the service.</li>
          <li>Circumvent moderation, safety, blocking, or rate-limiting systems.</li>
        </ul>
      </section>

      <section className="legal-section" id="coins">
        <h2><span className="legal-num">5</span>Coins and purchases</h2>
        <p>
          Coins are a virtual item used to power AI generation and other features. Coins have no cash
          value and are non-transferable. Purchases are handled by our payment provider (Razorpay) or
          the app store (Google Play) and are final and non-refundable except where required by law or
          platform policy. Prices and the coin cost of features may change.
        </p>
      </section>

      <section className="legal-section" id="moderation">
        <h2><span className="legal-num">6</span>Moderation and enforcement</h2>
        <p>
          We may remove content and suspend or terminate accounts that break these Terms or harm the
          community. Blocking and reporting tools are available and reviewed by our team.
        </p>
      </section>

      <section className="legal-section" id="availability">
        <h2><span className="legal-num">7</span>Service availability and changes</h2>
        <p>
          We&rsquo;re still building Hallune, and we may add, change, or discontinue features, or limit
          or suspend the service, at any time. We don&rsquo;t guarantee that the service will always be
          available, uninterrupted, or error-free.
        </p>
      </section>

      <section className="legal-section" id="termination">
        <h2><span className="legal-num">8</span>Ending your use</h2>
        <p>
          You can stop using Hallune and delete your account at any time from{' '}
          <strong>Settings → Delete Account</strong>, which permanently removes your data. We may
          suspend or terminate access if you break these Terms or to protect the service or its users.
        </p>
      </section>

      <section className="legal-section" id="disclaimers">
        <h2><span className="legal-num">9</span>Disclaimers</h2>
        <p>
          Hallune is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;, without warranties of
          any kind, whether express or implied, including fitness for a particular purpose and
          non-infringement. AI output is not professional, medical, or psychological advice.
        </p>
      </section>

      <section className="legal-section" id="liability">
        <h2><span className="legal-num">10</span>Limitation of liability</h2>
        <p>
          To the maximum extent permitted by law, Pravshi Technologies and its providers will not be
          liable for any indirect, incidental, special, consequential, or punitive damages, or any
          loss of data or profits, arising from your use of the service.
        </p>
      </section>

      <section className="legal-section" id="governing-law">
        <h2><span className="legal-num">11</span>Governing law</h2>
        <p>
          These Terms are governed by the laws of India, and you agree to the exclusive jurisdiction
          of the courts in India for any dispute relating to Hallune.
        </p>
        {/* TODO(owner): name the specific city/state whose courts have jurisdiction (usually where
            Pravshi Technologies is registered), e.g., "the courts of <city>, India". */}
      </section>

      <section className="legal-section" id="changes">
        <h2><span className="legal-num">12</span>Changes to these Terms</h2>
        <p>
          We may update these Terms from time to time. Material changes will be reflected by the
          &ldquo;Last updated&rdquo; date above and, where appropriate, notified in the app. Continued
          use after a change means you accept the updated Terms.
        </p>
      </section>

      <section className="legal-section" id="contact">
        <h2><span className="legal-num">13</span>Contact</h2>
        <p>
          Questions about these Terms:{' '}
          <a href="mailto:contact@pravshi.com">contact@pravshi.com</a> — Pravshi Technologies, India.
        </p>
      </section>
    </LegalLayout>
  );
}
