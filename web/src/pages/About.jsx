import React from 'react';
import { useNavigate } from 'react-router-dom';
import { API_BASE_URL } from '../lib/api';

const VERSION = '1.0.1';
const BUILD = '2';

export default function About() {
  const navigate = useNavigate();
  const open = (path) => window.open(`${API_BASE_URL}${path}`, '_blank', 'noopener');

  return (
    <div className="settings">
      <div className="editp-head">
        <button className="ep-back" onClick={() => navigate('/help')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>About</h1>
        <span style={{ width: 38 }} />
      </div>

      <div className="about-logo-wrap">
        <div className="about-logo">🌙</div>
        <div className="about-brand">Hallune</div>
        <div className="about-tagline">Record, visualise, and share your dreams.</div>
        <div className="about-version">Version {VERSION} · Build {BUILD}</div>
      </div>

      <div className="set-card">
        <button className="set-row" onClick={() => open('/api/legal/privacy')}>
          <span className="set-ico">🛡️</span>
          <span className="set-body"><span className="set-lbl">Privacy Policy</span></span>
          <span className="set-chev">↗</span>
        </button>
        <button className="set-row" onClick={() => open('/api/legal/terms')}>
          <span className="set-ico">📄</span>
          <span className="set-body"><span className="set-lbl">Terms of Service</span></span>
          <span className="set-chev">↗</span>
        </button>
      </div>

      <p className="about-credit">Made with love for dreamers everywhere. ✨</p>
    </div>
  );
}
