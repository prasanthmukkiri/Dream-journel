import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AdminAuthProvider, useAdmin } from './AdminAuth.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import AdminUsers from './pages/AdminUsers.jsx';
import AdminDreams from './pages/AdminDreams.jsx';
import AdminModeration from './pages/AdminModeration.jsx';
import AdminPayments from './pages/AdminPayments.jsx';
import AdminEconomy from './pages/AdminEconomy.jsx';
import AdminAnalytics from './pages/AdminAnalytics.jsx';
import AdminNotifications from './pages/AdminNotifications.jsx';
import AdminStaff from './pages/AdminStaff.jsx';
import AdminSupport from './pages/AdminSupport.jsx';
import AdminSupportInbox from './pages/AdminSupportInbox.jsx';
import AdminKnowledgeBase from './pages/AdminKnowledgeBase.jsx';
import AdminAudit from './pages/AdminAudit.jsx';
import AdminSettings from './pages/AdminSettings.jsx';
import AdminSystem from './pages/AdminSystem.jsx';
import AdminSecurity from './pages/AdminSecurity.jsx';
import './admin.css';

function Guard({ children }) {
  const { admin, ready } = useAdmin();
  if (!ready) return <div className="adm-boot"><span className="adm-spin" /></div>;
  // Admins sign in through the normal login screen (same as Android).
  if (!admin) return <Navigate to="/login" replace />;
  return children;
}

export default function AdminApp() {
  return (
    <AdminAuthProvider>
      <Routes>
        <Route path="login" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<Guard><Inner /></Guard>} />
      </Routes>
    </AdminAuthProvider>
  );
}

function Inner() {
  const { admin } = useAdmin();

  // Customer-support agents get a focused console: inbox + bug reports only.
  if (admin?.role === 'support') {
    return (
      <Routes>
        <Route path="support-inbox" element={<AdminSupportInbox />} />
        <Route path="support" element={<AdminSupport />} />
        <Route path="security" element={<AdminSecurity />} />
        <Route path="*" element={<Navigate to="/admin/support-inbox" replace />} />
      </Routes>
    );
  }

  // Management: a moderation-focused console — users (view + temp-ban), dreams,
  // moderation, support inbox, bug reports. Everything else is superadmin's, and
  // these routes are also enforced server-side (not just hidden here).
  if (admin?.role === 'manager') {
    return (
      <Routes>
        <Route path="users" element={<AdminUsers />} />
        <Route path="dreams" element={<AdminDreams />} />
        <Route path="moderation" element={<AdminModeration />} />
        <Route path="support-inbox" element={<AdminSupportInbox />} />
        <Route path="support" element={<AdminSupport />} />
        <Route path="security" element={<AdminSecurity />} />
        <Route path="*" element={<Navigate to="/admin/moderation" replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<AdminDashboard />} />
      <Route path="users" element={<AdminUsers />} />
      <Route path="dreams" element={<AdminDreams />} />
      <Route path="moderation" element={<AdminModeration />} />
      <Route path="payments" element={<AdminPayments />} />
      <Route path="economy" element={admin?.role === 'superadmin' ? <AdminEconomy /> : <Navigate to="/admin" replace />} />
      <Route path="analytics" element={<AdminAnalytics />} />
      <Route path="notifications" element={<AdminNotifications />} />
      <Route path="staff" element={<AdminStaff />} />
      <Route path="support" element={<AdminSupport />} />
      <Route path="support-inbox" element={<AdminSupportInbox />} />
      <Route path="knowledge-base" element={<AdminKnowledgeBase />} />
      <Route path="audit" element={<AdminAudit />} />
      {/* App on/off & maintenance controls are superadmin-only */}
      <Route path="settings" element={admin?.role === 'superadmin' ? <AdminSettings /> : <Navigate to="/admin" replace />} />
      <Route path="system" element={admin?.role === 'superadmin' ? <AdminSystem /> : <Navigate to="/admin" replace />} />
      <Route path="security" element={<AdminSecurity />} />
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}
