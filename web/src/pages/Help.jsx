import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../auth.jsx';

const SUPPORT_EMAIL = 'support@pravshi.com';

function Row({ icon, label, sub, color, danger, onClick, external }) {
  return (
    <button className={'set-row' + (danger ? ' danger' : '')} onClick={onClick}>
      <span className="set-ico" style={color ? { background: color + '22', color } : undefined}>{icon}</span>
      <span className="set-body">
        <span className="set-lbl">{label}</span>
        {sub ? <span className="set-sub">{sub}</span> : null}
      </span>
      <span className="set-chev">{external ? '↗' : '›'}</span>
    </button>
  );
}

export default function Help() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [confirm, setConfirm] = useState(false);

  // Open a same-origin web route (the public legal pages) in a new tab.
  const openUrl = (path) => window.open(path, '_blank', 'noopener');
  const contact = () => { window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Hallune Support')}`; };

  const doDelete = async () => {
    try { await api.deleteAccount(); } catch { /* ignore */ }
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="settings">
      <div className="editp-head">
        <button className="ep-back" onClick={() => navigate('/settings')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>Help &amp; Support</h1>
        <span style={{ width: 38 }} />
      </div>
      <p className="help-hint">Most answers are here — no need to wait on an email.</p>

      <div className="set-section">GET HELP</div>
      <div className="set-card">
        <Row icon="🎧" color="#a855f7" label="Customer Support" sub="Instant answers — or chat with our team" onClick={() => navigate('/support')} />
        <Row icon="❓" label="FAQs" sub="Quick answers to common questions" onClick={() => navigate('/help/faq')} />
        <Row icon="✉️" color="#22d3ee" label="Email Support" sub="Prefer email? Write to us directly" onClick={contact} external />
      </div>

      <div className="set-section">SHARE FEEDBACK</div>
      <div className="set-card">
        <Row icon="🐞" color="#f87171" label="Report a Bug" sub="Something not working right?" onClick={() => navigate('/help/feedback?type=bug')} />
        <Row icon="💡" color="#fbbf24" label="Request a Feature" sub="Tell us what you'd love to see" onClick={() => navigate('/help/feedback?type=feature')} />
      </div>

      <div className="set-section">LEGAL</div>
      <div className="set-card">
        <Row icon="🛡️" label="Privacy Policy" onClick={() => openUrl('/privacy')} external />
        <Row icon="📄" label="Terms of Service" onClick={() => openUrl('/terms')} external />
        <Row icon="ℹ️" label="About" sub="Version & credits" onClick={() => navigate('/help/about')} />
      </div>

      <div className="set-section">ACCOUNT</div>
      <div className="set-card">
        <Row icon="🗑️" danger label="Delete Account" sub="Permanently delete everything" onClick={() => setConfirm(true)} />
      </div>

      {confirm ? (
        <div className="set-modal" onClick={() => setConfirm(false)}>
          <div className="set-dialog" onClick={(e) => e.stopPropagation()}>
            <h3>Delete account?</h3>
            <p>This permanently deletes your dreams, messages, and all your data. This cannot be undone.</p>
            <div className="set-dialog-actions">
              <button className="btn" onClick={() => setConfirm(false)}>Cancel</button>
              <button className="btn set-danger-btn" onClick={doDelete}>Delete Forever</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
