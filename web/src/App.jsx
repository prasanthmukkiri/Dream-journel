import React, { Suspense, useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth.jsx';
import { needsProfileCompletion } from './lib/api';
import lazyPage, { preloadWhenIdle } from './utils/lazyPage';
import AppShell from './components/AppShell.jsx';
import BootSplash from './components/BootSplash.jsx';
import GuestGate from './components/GuestGate.jsx';
import JoinModal from './components/JoinModal.jsx';
import MaintenanceScreen from './components/MaintenanceScreen.jsx';
// The feed is the landing page for guests and members alike, so it ships in the
// main bundle. Every other screen loads on demand.
import Feed from './pages/Feed.jsx';

const Login = lazyPage(() => import('./pages/Login.jsx'));
const Register = lazyPage(() => import('./pages/Register.jsx'));
const ForgotPassword = lazyPage(() => import('./pages/ForgotPassword.jsx'));
const Privacy = lazyPage(() => import('./pages/Privacy.jsx'));
const Terms = lazyPage(() => import('./pages/Terms.jsx'));
const Legal = lazyPage(() => import('./pages/Legal.jsx'));
const DeleteAccount = lazyPage(() => import('./pages/DeleteAccount.jsx'));
const ChildSafety = lazyPage(() => import('./pages/ChildSafety.jsx'));
const Onboarding = lazyPage(() => import('./pages/Onboarding.jsx'));
const CompleteProfile = lazyPage(() => import('./pages/CompleteProfile.jsx'));
const DreamDetail = lazyPage(() => import('./pages/DreamDetail.jsx'));
const TopArchive = lazyPage(() => import('./pages/TopArchive.jsx'));
const Matches = lazyPage(() => import('./pages/Matches.jsx'));
const Messages = lazyPage(() => import('./pages/Messages.jsx'));
const MessageRequests = lazyPage(() => import('./pages/MessageRequests.jsx'));
const Chat = lazyPage(() => import('./pages/Chat.jsx'));
const CreateDream = lazyPage(() => import('./pages/CreateDream.jsx'));
const CoinStore = lazyPage(() => import('./pages/CoinStore.jsx'));
const PayHandoff = lazyPage(() => import('./pages/PayHandoff.jsx'));
const Notifications = lazyPage(() => import('./pages/Notifications.jsx'));
const Search = lazyPage(() => import('./pages/Search.jsx'));
const Saved = lazyPage(() => import('./pages/Saved.jsx'));
const Connections = lazyPage(() => import('./pages/Connections.jsx'));
const WorldMap = lazyPage(() => import('./pages/WorldMap.jsx'));
const UserProfile = lazyPage(() => import('./pages/UserProfile.jsx'));
const FollowList = lazyPage(() => import('./pages/FollowList.jsx'));
const Profile = lazyPage(() => import('./pages/Profile.jsx'));
const EditProfile = lazyPage(() => import('./pages/EditProfile.jsx'));
const Settings = lazyPage(() => import('./pages/Settings.jsx'));
const AccountSecurity = lazyPage(() => import('./pages/AccountSecurity.jsx'));
const PersonalInfo = lazyPage(() => import('./pages/PersonalInfo.jsx'));
const DreamReport = lazyPage(() => import('./pages/DreamReport.jsx'));
const Help = lazyPage(() => import('./pages/Help.jsx'));
const Support = lazyPage(() => import('./pages/Support.jsx'));
const Faq = lazyPage(() => import('./pages/Faq.jsx'));
const Feedback = lazyPage(() => import('./pages/Feedback.jsx'));
const About = lazyPage(() => import('./pages/About.jsx'));
// The admin console is its own world (own auth, own stylesheet) — only staff
// who open /admin ever download it.
const AdminApp = lazyPage(() => import('./admin/AdminApp.jsx'));

// Where people usually go from the landing page: the tab bar, a dream, sign-in.
const LIKELY_NEXT = [DreamDetail, WorldMap, CreateDream, Messages, Matches, Notifications, Profile, UserProfile, Login, Register];

// Lazy pages that scripts/prerender.mjs bakes a first frame for. main.jsx loads
// the page's chunk before the first render, so the app takes over from the
// frame with the finished page instead of a loading state. (The feed, the other
// framed page, is already in the main bundle.)
export const FRAME_PAGES = {
  '/map': WorldMap, '/login': Login, '/register': Register, '/privacy': Privacy, '/terms': Terms,
  '/legal': Legal, '/delete-account': DeleteAccount, '/child-safety': ChildSafety,
};

// Routes a logged-out visitor may browse without signing in: the public feed
// (home), the Dream World map, an individual dream, and a public profile. Every
// other route sends a guest to the login page. (Web-only "guest browsing" — the
// mobile app is unchanged.)
const GUEST_PATHS = [/^\/$/, /^\/map$/, /^\/dream\/[^/]+$/, /^\/u\/[^/]+$/];
const isGuestPath = (p) => GUEST_PATHS.some((re) => re.test(p));

// Has any in-shell page been on screen yet? Until one has, the boot splash
// stays up while the landing page's chunk loads — otherwise a deep link like
// /dream/:id would go splash → empty shell → page.
let pageShown = false;
function PageShown() {
  // Committed only together with the page beside it, never while it suspends.
  useEffect(() => { pageShown = true; }, []);
  return null;
}

// After that, in-app navigation keeps the sidebar and tab bar in place and only
// the content area waits. The spinner holds off for a beat so a warm chunk
// never flashes it.
function PageFallback() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), 200);
    return () => clearTimeout(t);
  }, []);
  if (!pageShown) return <BootSplash />;
  return show ? <div className="full-center"><div className="spinner" /></div> : null;
}

function Protected({ children }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  // A returning member renders from their stored profile while the session is
  // re-checked in the background; only a token with no stored profile waits.
  if (!ready && !user) return <BootSplash />;
  if (!user) {
    // Let guests through to the public pages.
    if (isGuestPath(location.pathname)) return children;
    // Members-only route → a "Join Hallune" gate inside the shell, not a hard
    // redirect. Tapping through takes them to sign in.
    return <AppShell><GuestGate /></AppShell>;
  }
  // Social/phone signups are created without a full profile — force them to
  // finish it (username + dob/sex/country) before any app route. Judged on the
  // fresh profile: the stored one may predate finishing it on another device.
  if (ready && needsProfileCompletion(user) && location.pathname !== '/complete-profile') {
    return <Navigate to="/complete-profile" replace />;
  }
  return children;
}

export default function App() {
  useEffect(() => { preloadWhenIdle(LIKELY_NEXT); }, []);

  return (
    <AuthProvider>
      <div className="nebula" />
      <MaintenanceScreen />
      <JoinModal />
      <Suspense fallback={<BootSplash />}>
        <Routes>
          {/* Admin control center — its own auth, separate from the consumer app */}
          <Route path="/admin/*" element={<AdminApp />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          {/* Legal — PUBLIC on purpose: Google's OAuth review and any prospective user must be
              able to read these while signed out, so they live outside <Protected>. */}
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/legal" element={<Legal />} />
          {/* Google Play requires the account-deletion instructions to be readable
              without signing in — someone locked out of their account is exactly
              who needs them. */}
          <Route path="/delete-account" element={<DeleteAccount />} />
          {/* Play requires Social-category apps to publish child safety standards
              at a public URL. */}
          <Route path="/child-safety" element={<ChildSafety />} />
          {/* Mobile → web coin checkout bridge (exchanges a one-time token, then → /coins) */}
          <Route path="/pay" element={<PayHandoff />} />
          {/* Onboarding — authenticated but full-screen (outside the app shell) */}
          <Route path="/onboarding" element={<Protected><Onboarding /></Protected>} />
          <Route path="/complete-profile" element={<Protected><CompleteProfile /></Protected>} />
          <Route
            path="/*"
            element={
              <Protected>
                <AppShell>
                  <Suspense fallback={<PageFallback />}>
                    <PageShown />
                    <Routes>
                      <Route path="/" element={<Feed />} />
                      <Route path="/dream/:id" element={<DreamDetail />} />
                      <Route path="/top" element={<TopArchive />} />
                      <Route path="/create" element={<CreateDream />} />
                      <Route path="/coins" element={<CoinStore />} />
                      <Route path="/notifications" element={<Notifications />} />
                      <Route path="/search" element={<Search />} />
                      <Route path="/saved" element={<Saved />} />
                      <Route path="/connections" element={<Connections />} />
                      <Route path="/map" element={<WorldMap />} />
                      <Route path="/u/:username" element={<UserProfile />} />
                      <Route path="/u/:username/:tab" element={<FollowList />} />
                      <Route path="/matches" element={<Matches />} />
                      <Route path="/messages" element={<Messages />} />
                      <Route path="/messages/requests" element={<MessageRequests />} />
                      <Route path="/messages/:id" element={<Chat />} />
                      <Route path="/profile" element={<Profile />} />
                      <Route path="/profile/edit" element={<EditProfile />} />
                      <Route path="/settings" element={<Settings />} />
                      <Route path="/settings/security" element={<AccountSecurity />} />
                      <Route path="/settings/personal" element={<PersonalInfo />} />
                      <Route path="/settings/report" element={<DreamReport />} />
                      <Route path="/help" element={<Help />} />
                      <Route path="/support" element={<Support />} />
                      <Route path="/help/faq" element={<Faq />} />
                      <Route path="/help/feedback" element={<Feedback />} />
                      <Route path="/help/about" element={<About />} />
                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </Suspense>
                </AppShell>
              </Protected>
            }
          />
        </Routes>
      </Suspense>
    </AuthProvider>
  );
}
