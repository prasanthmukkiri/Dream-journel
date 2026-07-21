import React from 'react';

// App-wide safety net. A render error anywhere below this boundary is caught
// here instead of white-screening the whole SPA (React unmounts the entire tree
// on an uncaught render throw). The user sees a calm, on-brand recovery screen
// rather than a blank page — the difference between "the app crashed" and "a
// screen hiccuped."
//
// Styles are inline on purpose: this must render even if the stylesheet failed
// to load or the error IS in the styling layer.
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    // Surface it for diagnostics without leaking internals to the user.
    // eslint-disable-next-line no-console
    console.error('ErrorBoundary caught a render error:', error, info?.componentStack);
    // Report to Sentry if the SDK is present (no hard dependency).
    try { if (window.Sentry?.captureException) window.Sentry.captureException(error); } catch { /* noop */ }
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div style={S.wrap}>
        <div style={S.card}>
          <div style={S.orb}>🌙</div>
          <h1 style={S.title}>Something interrupted your dream</h1>
          <p style={S.body}>
            A part of the page ran into an unexpected error. It’s not your fault, and
            your data is safe. Reloading usually clears it.
          </p>
          <div style={S.actions}>
            <button style={S.primary} onClick={() => window.location.reload()}>Reload</button>
            <button style={S.ghost} onClick={() => { window.location.href = '/'; }}>Back to feed</button>
          </div>
        </div>
      </div>
    );
  }
}

const S = {
  wrap: {
    minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '24px',
    background: 'radial-gradient(60vw 60vw at 20% -10%, rgba(124,58,237,0.18), transparent 60%), #07060f',
    color: '#e8e6f3', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  },
  card: {
    maxWidth: 420, textAlign: 'center', background: 'rgba(255,255,255,0.04)',
    border: '1px solid rgba(255,255,255,0.09)', borderRadius: 20, padding: '34px 28px',
  },
  orb: {
    width: 56, height: 56, borderRadius: '50%', margin: '0 auto 18px', display: 'grid',
    placeItems: 'center', fontSize: 26,
    background: 'linear-gradient(135deg, #7c3aed, #ec4899)',
  },
  title: { fontSize: 20, fontWeight: 800, margin: '0 0 10px' },
  body: { fontSize: 14, lineHeight: 1.55, color: '#9d93bd', margin: '0 0 22px' },
  actions: { display: 'flex', gap: 10, justifyContent: 'center' },
  primary: {
    border: 'none', borderRadius: 999, padding: '11px 22px', fontWeight: 800, fontSize: 14,
    color: '#fff', cursor: 'pointer', background: 'linear-gradient(90deg, #7c3aed, #ec4899)',
  },
  ghost: {
    borderRadius: 999, padding: '11px 20px', fontWeight: 700, fontSize: 14, cursor: 'pointer',
    color: '#cdc6e8', background: 'transparent', border: '1px solid rgba(255,255,255,0.14)',
  },
};
