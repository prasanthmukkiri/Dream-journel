import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth.jsx';
import AppShell from './components/AppShell.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import Feed from './pages/Feed.jsx';
import Onboarding from './pages/Onboarding.jsx';
import DreamDetail from './pages/DreamDetail.jsx';
import TopArchive from './pages/TopArchive.jsx';
import Matches from './pages/Matches.jsx';
import Messages from './pages/Messages.jsx';
import MessageRequests from './pages/MessageRequests.jsx';
import Chat from './pages/Chat.jsx';
import CreateDream from './pages/CreateDream.jsx';
import CoinStore from './pages/CoinStore.jsx';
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
import Help from './pages/Help.jsx';
import Support from './pages/Support.jsx';
import Faq from './pages/Faq.jsx';
import Feedback from './pages/Feedback.jsx';
import About from './pages/About.jsx';
import Placeholder from './pages/Placeholder.jsx';
import AdminApp from './admin/AdminApp.jsx';
import MaintenanceScreen from './components/MaintenanceScreen.jsx';

function Protected({ children }) {
  const { user, ready } = useAuth();
  if (!ready) return <div className="full-center"><div className="spinner" /></div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <div className="nebula" />
      <MaintenanceScreen />
      <Routes>
        {/* Admin control center — its own auth, separate from the consumer app */}
        <Route path="/admin/*" element={<AdminApp />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        {/* Onboarding — authenticated but full-screen (outside the app shell) */}
        <Route path="/onboarding" element={<Protected><Onboarding /></Protected>} />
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
