// Build-time only — loaded by scripts/prerender.mjs, never part of the client
// bundle. Renders the real first screen of each public page (in its loading
// state) to static HTML, so the first paint before the bundle runs IS the page
// — sidebar, feed skeleton, sign-in form — not a stand-in that later jumps.
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { AuthCtx } from './auth.jsx';
import AppShell from './components/AppShell.jsx';
import Feed from './pages/Feed.jsx';
import WorldMap from './pages/WorldMap.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Privacy from './pages/Privacy.jsx';
import Terms from './pages/Terms.jsx';
import Legal from './pages/Legal.jsx';
import DeleteAccount from './pages/DeleteAccount.jsx';
import ChildSafety from './pages/ChildSafety.jsx';

const PAGES = {
  '/': () => <AppShell><Feed /></AppShell>,
  '/map': () => <AppShell><WorldMap /></AppShell>,
  '/login': Login,
  '/register': Register,
  '/privacy': Privacy,
  '/terms': Terms,
  '/legal': Legal,
  '/delete-account': DeleteAccount,
  '/child-safety': ChildSafety,
};

// Pages that look different once signed in get a second, member version of the
// frame; index.html shows whichever matches the stored session.
export const MEMBER_PAGES = ['/', '/map'];

// A stand-in member: the sidebar's name/handle are hidden in the frame
// (`.frame .sf-user`) and the real ones appear when the app mounts.
const MEMBER = { id: 'frame', username: 'x', full_name: '', dob: '-', sex: '-', country: '-' };
const noop = () => {};

export function renderFrame(path, { member = false } = {}) {
  const Page = PAGES[path];
  if (!Page) return null;
  const auth = {
    user: member ? MEMBER : null, ready: true, setUser: noop, login: noop, register: noop,
    loginWithGoogle: noop, loginWithPhone: noop, handoffLogin: noop, logout: noop,
  };
  return renderToStaticMarkup(
    <AuthCtx.Provider value={auth}>
      <StaticRouter location={path}>
        <Page />
      </StaticRouter>
    </AuthCtx.Provider>
  );
}
