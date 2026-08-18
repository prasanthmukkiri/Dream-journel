import React from 'react';
import LegalLayout from '../components/LegalLayout.jsx';
import { LEGAL_UPDATED } from './Privacy.jsx';

// Public account-deletion instructions. Google Play requires this to be reachable
// WITHOUT signing in — a reviewer, or someone who has lost access to their
// account, has to be able to read it. So it lives outside Protected alongside
// the other legal pages, and the email route below exists precisely for people
// who can no longer log in to use the in-app option.
export default function DeleteAccount() {
  return (
    <LegalLayout eyebrow="Hallune" title="Delete your account" updated={LEGAL_UPDATED} current="delete">
      <p>
        You can delete your Hallune account and its data at any time. There are two ways to do it —
        the first is instant, the second is for anyone who can no longer sign in.
      </p>

      <h2>Delete it yourself, in the app</h2>
      <p>This removes the account immediately and needs no approval from us.</p>
      <ol>
        <li>Open Hallune on Android, or go to <a href="https://hallune.pravshi.com">hallune.pravshi.com</a>.</li>
        <li>Sign in, then open <strong>Settings</strong>.</li>
        <li>Choose <strong>Delete account</strong> and confirm.</li>
      </ol>

      <h2>Ask us to delete it</h2>
      <p>
        If you have lost access to your account — a forgotten password, an email address you no
        longer control — email{' '}
        <a href="mailto:support@pravshi.com?subject=Delete%20my%20Hallune%20account">support@pravshi.com</a>{' '}
        from the address on the account, with the subject <em>Delete my Hallune account</em>. We may
        ask one or two questions to confirm the account is yours before we act, so that nobody else
        can delete it. We respond within 30 days and usually much sooner.
      </p>

      <h2>What gets deleted</h2>
      <p>Deleting your account permanently removes:</p>
      <ul>
        <li>Your profile — username, name, email address, date of birth, sex and country</li>
        <li>Every dream you have written, including its AI-generated images and any audio you recorded</li>
        <li>Your comments, votes, saved dreams and dream-map pins</li>
        <li>Your messages, connections and dream matches</li>
        <li>Your coin balance and any unused coins, which are not refundable and not transferable</li>
        <li>Your push notification tokens, so notifications stop immediately</li>
      </ul>

      <h2>What we keep, and for how long</h2>
      <p>
        Records are removed from our active database promptly. Associated media is purged from our
        storage and CDN within <strong>30 days</strong>. A copy may persist for a limited period in
        encrypted backups before those rotate out.
      </p>
      <p>
        We retain a minimal record of completed purchases where tax and accounting law requires it.
        That record is not linked to your dreams or your profile, and it is not used for anything
        else. If a dream of yours was reported and acted on, we may keep the moderation record so
        the same content cannot simply be re-posted.
      </p>

      <h2>Before you go</h2>
      <p>
        Deletion is permanent — we cannot restore an account, its dreams or its coins afterwards.
        If you would rather step away without losing anything, you can make your profile private
        and turn off notifications in <strong>Settings</strong> instead, and your dreams stay yours.
      </p>

      <p>
        Questions about any of this: <a href="mailto:support@pravshi.com">support@pravshi.com</a>.
        For the full picture of what we collect and why, see our{' '}
        <a href="/privacy">Privacy Policy</a>.
      </p>
    </LegalLayout>
  );
}
