import { createElement, lazy, useState } from 'react';

// Route-level code splitting. Each page becomes its own chunk, so the first
// visit downloads the app shell + the page it landed on, not all ~40 screens
// and the admin console.
//
// A tab left open across a deploy still points at the previous build's chunk
// names, which no longer exist on the server — the next navigation then fails
// to import. Reloading picks up the new build. The timestamp guard stops a
// chunk that is genuinely unreachable (offline, CDN outage) from looping
// reloads: after one attempt, the error reaches the ErrorBoundary instead,
// whose Reload button lets the visitor retry.
const RELOAD_KEY = 'hallune:chunk-reload';
const RELOAD_WINDOW_MS = 60 * 1000;

function reloadOnceForStaleChunk(err) {
  // Offline, a reload would only swap the app for the browser's error page.
  if (navigator.onLine === false) throw err;
  let last = 0;
  try { last = Number(sessionStorage.getItem(RELOAD_KEY)) || 0; } catch { /* storage blocked */ }
  if (Date.now() - last < RELOAD_WINDOW_MS) throw err;
  try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch { /* storage blocked */ }
  window.location.reload();
  return new Promise(() => {}); // keep Suspense on the fallback while the page reloads
}

export default function lazyPage(factory) {
  // Once the chunk is in, render the page directly: React.lazy alone suspends
  // for a tick even on a loaded module, which would flash the fallback over a
  // prerendered frame or a preloaded route.
  let Loaded = null;
  const load = () => factory().then((m) => { Loaded = m.default; return m; });
  const Lazy = lazy(() => load().catch(reloadOnceForStaleChunk));
  function Page(props) {
    // Pinned per mount: switching from Lazy to Loaded mid-life would remount
    // the page and drop its state.
    const [Component] = useState(() => Loaded || Lazy);
    return createElement(Component, props);
  }
  // Warm the chunk ahead of navigation. Failures are silent here — a real
  // navigation retries through the reload guard above.
  Page.preload = () => load().catch(() => {});
  return Page;
}

// Fetch the chunks for the screens people usually open next, once the landing
// page has painted and the browser is idle — so those navigations don't wait
// on the network. Skipped when the visitor has asked to save data.
export function preloadWhenIdle(pages) {
  const conn = navigator.connection;
  if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ''))) return;
  const run = () => pages.forEach((p) => p.preload());
  const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 1500));
  if (document.readyState === 'complete') idle(run, { timeout: 4000 });
  else window.addEventListener('load', () => idle(run, { timeout: 4000 }), { once: true });
}
