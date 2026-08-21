import React from 'react';
import LegalLayout from '../components/LegalLayout.jsx';
import { LEGAL_UPDATED } from './Privacy.jsx';

// Google Play requires every app in the Social category to publish its child
// safety standards (the CSAE policy) at a public URL, so this sits outside
// Protected with the other legal pages. Everything claimed here describes
// controls the app actually has — the age gate, the moderation that runs before
// content goes public, in-app reporting, and admin removal/ban.
export default function ChildSafety() {
  return (
    <LegalLayout eyebrow="Hallune" title="Child safety standards" updated={LEGAL_UPDATED} current="child-safety">
      <p>
        Hallune has zero tolerance for child sexual abuse and exploitation (CSAE). Content that
        sexualises, endangers, or exploits a child is forbidden here, and so is any attempt to use
        Hallune to find, groom, or contact a child. This page sets out the standards we hold, how to
        report something, and what we do when you do.
      </p>

      <h2>Hallune is for adults</h2>
      <p>
        Hallune is an <strong>18+ service</strong>. We ask for date of birth at sign-up and refuse
        accounts for anyone under 18, and our Play Store listing is rated for adults. If we learn
        that an account belongs to a minor, we remove it.
      </p>

      <h2>What is not allowed</h2>
      <ul>
        <li>Any imagery, text, or audio that sexualises a minor — real, drawn, written or AI-generated</li>
        <li>Using our AI tools to attempt to produce such material</li>
        <li>Grooming, solicitation, or sexual conversation directed at a minor</li>
        <li>Sharing, requesting, or linking to CSAE material anywhere on the service</li>
      </ul>
      <p>
        This applies to dreams, images, comments, messages, profiles and usernames alike. Because
        Hallune generates imagery from what you write, it applies to prompts as much as to posts.
      </p>

      <h2>How we prevent it</h2>
      <ul>
        <li><strong>Age gate.</strong> Accounts require a date of birth and are refused to under-18s.</li>
        <li><strong>Automated screening.</strong> Dream text is checked before it can be posted publicly, and every AI-generated image is scanned before it can appear to anyone else. Content that fails is withheld and flagged for review.</li>
        <li><strong>Human review.</strong> Flagged and reported content goes to a moderation queue our team works through.</li>
      </ul>

      <h2>How to report</h2>
      <p>
        Every public dream and every comment carries a <strong>Report</strong> action in the app —
        use it, and tell us what you saw. You can also block any account from their profile.
      </p>
      <p>
        For anything involving a child, please also email{' '}
        <a href="mailto:support@pravshi.com?subject=Child%20safety%20report">support@pravshi.com</a>{' '}
        with the subject <em>Child safety report</em>. Reports of this kind are prioritised above all
        other support, and you do not need an account to send one.
      </p>

      <h2>What we do about it</h2>
      <ul>
        <li>We remove the content, usually within hours of it reaching us</li>
        <li>We terminate the account and block the person from creating another</li>
        <li>We preserve the relevant records so investigators can act on them</li>
        <li>We report to the appropriate authorities, including the National Center for Missing &amp; Exploited Children (NCMEC) and Indian law enforcement, and we cooperate with lawful requests</li>
      </ul>

      <h2>Legal compliance</h2>
      <p>
        We operate under Indian law, including the Protection of Children from Sexual Offences
        (POCSO) Act, 2012, the Information Technology Act, 2000 and its Intermediary Guidelines, and
        the Digital Personal Data Protection Act, 2023. We comply with Google Play&rsquo;s Child
        Safety Standards policy and with valid legal process in the jurisdictions where we operate.
      </p>

      <h2>Point of contact</h2>
      <p>
        Child safety matters, including questions about these standards and requests from law
        enforcement, reach us at{' '}
        <a href="mailto:support@pravshi.com">support@pravshi.com</a>. Hallune is published by
        Pravshi Technologies, India.
      </p>

      <p>
        See also our <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.
      </p>
    </LegalLayout>
  );
}
