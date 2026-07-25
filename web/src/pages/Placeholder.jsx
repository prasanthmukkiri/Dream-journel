import React from 'react';

// Temporary page for sections still being built on web.
export default function Placeholder({ title, icon }) {
  return (
    <div>
      <div className="page-head"><h1 className="page-title">{title}</h1></div>
      <div className="state">
        <div style={{ fontSize: 44 }}>{icon}</div>
        <div style={{ fontSize: 18, color: 'var(--text)' }}>Coming to the web soon</div>
        <div style={{ maxWidth: 380 }}>This section is being built for the desktop web app. It’s already available in the Hallune mobile app.</div>
      </div>
    </div>
  );
}
