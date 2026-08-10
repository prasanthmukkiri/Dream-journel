import React from 'react';
import { Link } from 'react-router-dom';
import LegalLayout from '../components/LegalLayout.jsx';
import { LEGAL_UPDATED } from './Privacy.jsx';

export default function Legal() {
  return (
    <LegalLayout eyebrow="Hallune" title="Legal" updated={LEGAL_UPDATED} current="legal">
      <p>
        The policies that govern Hallune, the AI dream journal by{' '}
        <strong>Pravshi Technologies</strong>. For anything else, email{' '}
        <a href="mailto:contact@pravshi.com">contact@pravshi.com</a>.
      </p>

      <div className="legal-index-grid">
        <Link to="/privacy" className="legal-card">
          <h2>Privacy Policy <span className="legal-card-arrow">→</span></h2>
          <p>What we collect, how your dreams are processed by AI, who we share data with, and your rights.</p>
        </Link>
        <Link to="/terms" className="legal-card">
          <h2>Terms of Service <span className="legal-card-arrow">→</span></h2>
          <p>The rules for using Hallune — your content and ownership, acceptable use, coins, and more.</p>
        </Link>
      </div>
    </LegalLayout>
  );
}
