import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App, { FRAME_PAGES } from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { initViewportHeight } from './utils/viewportHeight';
import './styles.css';

initViewportHeight(); // publish real viewport height (--win-h) before first paint

const root = createRoot(document.getElementById('root'));
const app = (
  <React.StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>
);

// On a public page, a prerendered frame of that page is already on screen
// (scripts/prerender.mjs). Load the page's chunk first so the first render is
// the finished page, not a loading state, and swap it in within one frame.
// The frame's CSS animations (entrance, ambient drift, skeleton shimmer) have
// been running since first paint; the app's copies pick up from the same
// moment instead of replaying the entrance.
const framed = !!document.querySelector('#root > .frame');
const page = framed && FRAME_PAGES[location.pathname.replace(/\/+$/, '') || '/'];

(page ? page.preload() : Promise.resolve()).then(() => {
  const started = new Map();
  if (framed && document.getAnimations) {
    for (const a of document.getAnimations()) {
      if (a.animationName && !started.has(a.animationName)) started.set(a.animationName, a.startTime);
    }
  }
  flushSync(() => root.render(app));
  if (started.size) {
    for (const a of document.getAnimations()) {
      const t = started.get(a.animationName);
      if (t != null) a.startTime = t;
    }
  }
});
