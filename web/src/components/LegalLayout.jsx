import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import '../legal.css';

// Shared chrome for the public legal pages (/privacy, /terms, /legal). Rendered
// OUTSIDE the app's Protected shell, so it must be fully self-contained and
// readable while signed out. Light black-&-white theme to match pravshi.com.
//
// `current` marks the active top-nav link; `updated` is the "Last updated" date.
export default function LegalLayout({ eyebrow = 'Legal', title, updated, current, children }) {
  // These pages set their own <title> so a logged-out visitor / crawler sees the
  // right page name; restore nothing on unmount (the app manages its own title).
  useEffect(() => {
    if (title) document.title = `${title} · Hallune`;
  }, [title]);

  return (
    <div className="legal-page">
      <div className="legal-topbar">
        <div className="legal-topbar-inner">
          <Link to="/" className="legal-wordmark">Hallune</Link>
          <nav className="legal-topnav" aria-label="Legal">
            <Link to="/privacy" aria-current={current === 'privacy' ? 'page' : undefined}>Privacy</Link>
            <Link to="/terms" aria-current={current === 'terms' ? 'page' : undefined}>Terms</Link>
          </nav>
        </div>
      </div>

      <main className="legal-main">
        <header className="legal-header">
          {eyebrow ? <p className="legal-eyebrow">{eyebrow}</p> : null}
          <h1 className="legal-title">{title}</h1>
          {updated ? <p className="legal-updated">Last updated · {updated}</p> : null}
        </header>

        {children}

        <footer className="legal-footer">
          <span>
            © {new Date().getFullYear()} Pravshi Technologies. Hallune is a product of{' '}
            <a href="https://www.pravshi.com" target="_blank" rel="noopener noreferrer">Pravshi</a>.
          </span>
          <nav aria-label="Legal footer">
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            <a href="https://www.instagram.com/hallune.app/" target="_blank" rel="noopener noreferrer">Instagram</a>
            <a href="mailto:contact@pravshi.com">Contact</a>
          </nav>
        </footer>
      </main>
    </div>
  );
}
