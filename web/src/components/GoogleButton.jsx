import React, { useEffect, useRef } from 'react';

// Same web client ID the backend verifies the ID token against. The client ID
// is a public identifier, so the hardcoded fallback is safe if .env is missing.
const CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ||
  '787160850952-k8uqsojh37pf6n0cjcu3skorf7b7t1lj.apps.googleusercontent.com';

// Load Google Identity Services once, shared across mounts.
let gisPromise = null;
function loadGis() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load Google Sign-In. Check your connection.'));
    document.head.appendChild(s);
  });
  return gisPromise;
}

// Renders Google's official "Continue with Google" button and hands the
// returned ID token (credential) back to the parent via onCredential.
export default function GoogleButton({ onCredential, onError, width = 360 }) {
  const ref = useRef(null);

  useEffect(() => {
    let cancelled = false;
    loadGis()
      .then(() => {
        if (cancelled || !ref.current) return;
        window.google.accounts.id.initialize({
          client_id: CLIENT_ID,
          callback: (resp) => {
            if (resp?.credential) onCredential(resp.credential);
            else onError?.(new Error('No credential returned from Google.'));
          },
        });
        window.google.accounts.id.renderButton(ref.current, {
          type: 'standard',
          theme: 'filled_black',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          logo_alignment: 'center',
          width,
        });
      })
      .catch((e) => onError?.(e));
    return () => {
      cancelled = true;
    };
  }, [onCredential, onError, width]);

  return <div ref={ref} className="gbtn" />;
}
