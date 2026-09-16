import React from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth.jsx';
import { needsProfileCompletion } from './lib/api';
import AppShell from './components/AppShell.jsx';
import GuestGate from './components/GuestGate.jsx';
import JoinModal from './components/JoinModal.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import Privacy from './pages/Privacy.jsx';
import Terms from './pages/Terms.jsx';
import Legal from './pages/Legal.jsx';
import DeleteAccount from './pages/DeleteAccount.jsx';
import ChildSafety from './pages/ChildSafety.jsx';
import Feed from './pages/Feed.jsx';
import Onboarding from './pages/Onboarding.jsx';
import CompleteProfile from './pages/CompleteProfile.jsx';
import DreamDetail from './pages/DreamDetail.jsx';
import TopArchive from './pages/TopArchive.jsx';
import Matches from './pages/Matches.jsx';
import Messages from './pages/Messages.jsx';
import MessageRequests from './pages/MessageRequests.jsx';
import Chat from './pages/Chat.jsx';
import CreateDream from './pages/CreateDream.jsx';
import CoinStore from './pages/CoinStore.jsx';
import PayHandoff from './pages/PayHandoff.jsx';
import Notifications from './pages/Notifications.jsx';
import Search from './pages/Search.jsx';
import Saved from './pages/Saved.jsx';
import Connections from './pages/Connections.jsx';
import WorldMap from './pages/WorldMap.jsx';
import UserProfile from './pages/UserProfile.jsx';
import FollowList from './pages/FollowList.jsx';
import Profile from './pages/Profile.jsx';
import EditProfile from './pages/EditProfile.jsx';
import Settings from './pages/Settings.jsx';
import AccountSecurity from './pages/AccountSecurity.jsx';
import PersonalInfo from './pages/PersonalInfo.jsx';
import DreamReport from './pages/DreamReport.jsx';
import Help from './pages/Help.jsx';
import Support from './pages/Support.jsx';
import Faq from './pages/Faq.jsx';
import Feedback from './pages/Feedback.jsx';
import About from './pages/About.jsx';
import Placeholder from './pages/Placeholder.jsx';
import AdminApp from './admin/AdminApp.jsx';
import MaintenanceScreen from './components/MaintenanceScreen.jsx';

// Routes a logged-out visitor may browse without signing in: the public feed
// (home), the Dream World map, an individual dream, and a public profile. Every
// other route sends a guest to the login page. (Web-only "guest browsing" — the
// mobile app is unchanged.)
const GUEST_PATHS = [/^\/$/, /^\/map$/, /^\/dream\/[^/]+$/, /^\/u\/[^/]+$/];
const isGuestPath = (p) => GUEST_PATHS.some((re) => re.test(p));

function Protected({ children }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <div className="full-center"><div className="spinner" /></div>;
  if (!user) {
    // Let guests through to the public pages.
    if (isGuestPath(location.pathname)) return children;
    // Members-only route → a "Join Hallune" gate inside the shell, not a hard
    // redirect. Tapping through takes them to sign in.
    return <AppShell><GuestGate /></AppShell>;
  }
  // Social/phone signups are created without a full profile — force them to
  // finish it (username + dob/sex/country) before any app route.
  if (needsProfileCompletion(user) && location.pathname !== '/complete-profile') {
    return <Navigate to="/complete-profile" replace />;
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <div className="nebula" />
      <MaintenanceScreen />
      <JoinModal />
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
              </AppShell>
            </Protected>
          }
        />
      </Routes>
    </AuthProvider>
  );
}
