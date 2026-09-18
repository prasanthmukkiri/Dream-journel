import axios from 'axios';
import { Platform, DeviceEventEmitter } from 'react-native';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getToken, setToken, clearToken } from '../utils/tokenStore';
import { logError } from '../utils/logError';

// In dev, reach the backend on the machine serving Metro.
//  • Android EMULATOR → 10.0.2.2 (its special alias to the host loopback; not
//    firewall-blocked and always works, regardless of what Expo reports).
//  • Physical device → the PC's LAN IP from Expo's hostUri (same Wi-Fi).
//  • iOS / fallback → hostUri host or localhost.
function devBackendHost() {
  let isPhysical = false;
  try { isPhysical = !!require('expo-device').isDevice; } catch (_) {}
  if (Platform.OS === 'android' && !isPhysical) return '10.0.2.2';
  const hostUri = Constants?.expoConfig?.hostUri || Constants?.expoGoConfig?.debuggerHost || '';
  const host = hostUri.split(':')[0];
  return host || '10.0.2.2';
}

// Production API host. This value is COMPILED INTO THE APK at build time, so a
// build that ships to testers can't be repointed without a new release — keep it
// in app.json (expo.extra.API_URL) and set it before running `eas build`.
const PROD_API_URL =
  Constants?.expoConfig?.extra?.API_URL ||
  Constants?.manifest?.extra?.API_URL ||
  'https://api.pravshi.com';

// On web, talk to the backend on the same host that served the page (the
// Android-emulator alias 10.0.2.2 is meaningless in a browser). Native dev keeps
// the emulator/LAN resolution.
// Native dev can point at the deployed Railway API instead of a local backend by
// starting Metro with EXPO_PUBLIC_API_URL=https://api.pravshi.com — handy for
// testing against the real backend without running one locally. Empty → local.
const DEV_API_OVERRIDE = (typeof process !== 'undefined' && process.env && process.env.EXPO_PUBLIC_API_URL) || '';
const BASE_URL = __DEV__
  ? (DEV_API_OVERRIDE || (Platform.OS === 'web'
      ? `${window.location.protocol}//${window.location.hostname}:5000`
      : `http://${devBackendHost()}:5000`))
  : PROD_API_URL;
export const API_BASE_URL = BASE_URL;

const api = axios.create({
  baseURL: BASE_URL,
  timeout: 60000,
  withCredentials: true,
});

let navigationRef = null;

export const setNavigationRef = (ref) => {
  navigationRef = ref;
};

api.interceptors.request.use(
  async (config) => {
    const token = await getToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Single-flight refresh: when several requests 401 at once (e.g. the app resumes
// with an expired token), they must share ONE /auth/refresh call. Otherwise, with
// refresh-token rotation, the first call rotates the token and the rest send a
// now-invalid cookie → fail → the user is logged out mid-session.
let refreshPromise = null;
function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = axios
      .post(`${BASE_URL}/api/auth/refresh`, {}, { withCredentials: true })
      .then(async ({ data }) => { await setToken(data.accessToken); return data.accessToken; })
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
      originalRequest._retry = true;

      try {
        const token = await refreshAccessToken(); // shared across concurrent 401s
        originalRequest.headers.Authorization = `Bearer ${token}`;
        return api(originalRequest);
      } catch (refreshErr) {
        logError('auth.refresh', refreshErr); // session refresh failed → logging out
        await clearToken();
        await AsyncStorage.removeItem('user');
        if (navigationRef) {
          navigationRef.reset({ index: 0, routes: [{ name: 'Login' }] });
        }
      }
    }

    // App-wide maintenance: while an admin has maintenance / app-off on, every
    // content route returns 503 { maintenance:true }. Surface it once, globally,
    // so a single overlay shows the message instead of every screen erroring.
    if (error.response?.status === 503 && error.response.data?.maintenance) {
      DeviceEventEmitter.emit('maintenance', error.response.data?.error || '');
    }

    return Promise.reject(error);
  }
);

// Ungated maintenance probe — used by the maintenance overlay to auto-recover.
export const getStatus = () => api.get('/api/status');

// Auth — phone OTP
export const sendOTP = (phone) =>
  api.post('/api/auth/send-otp', { phone });

export const verifyOTP = (phone, otp) =>
  api.post('/api/auth/verify-otp', { phone, otp });

// Auth — email + password
export const loginEmail = (email, password, totpCode, adminOtp) =>
  api.post('/api/auth/login', { email, password, ...(totpCode ? { totpCode } : {}), ...(adminOtp ? { adminOtp } : {}) });

// mode 'register' upserts — signs in existing users AND creates new ones, so
// "Continue with Google" works from both the login and the register screens.
export const loginGoogle = (idToken, mode = 'register') =>
  api.post('/api/auth/google', { idToken, mode });

export const checkUsername = (username) =>
  api.get(`/api/auth/check-username/${username}`);

export const sendEmailOTP = (email) =>
  api.post('/api/auth/send-email-otp', { email });

export const verifyEmailOTP = (email, otp) =>
  api.post('/api/auth/verify-email-otp', { email, otp });

export const register = (data) =>
  api.post('/api/auth/register', data);

export const refreshToken = () =>
  api.post('/api/auth/refresh');

export const forgotPassword = (email) =>
  api.post('/api/auth/forgot-password', { email });

export const resetPassword = (email, otp, newPassword) =>
  api.post('/api/auth/reset-password', { email, otp, newPassword });

export const logout = () =>
  api.post('/api/auth/logout');

// Dreams

export const getFeed = (page = 1) =>
  api.get(`/api/dreams/feed?page=${page}`);

export const getDream = (dreamId) =>
  api.get(`/api/dreams/${dreamId}`);

// ─── Reddit-style posts (posts = public dreams) ───────────────────────────
export const fetchFeed = (sort = 'hot', cursor = 0) =>
  api.get(`/api/posts?sort=${sort}&cursor=${cursor ?? 0}`);
export const getPost = (id) => api.get(`/api/posts/${id}`);
export const createPost = ({ title, body, withImage = false, isPublic = true, anonymous = false, lat = null, lng = null }) =>
  api.post('/api/posts', { title, body, withImage, isPublic, anonymous, lat, lng }, { timeout: withImage ? 120000 : 30000 });
export const transcribeDream = (audio, mimeType) =>
  api.post('/api/dreams/transcribe', { audio, ...(mimeType ? { mimeType } : {}) }, { timeout: 60000 });
export const vote = (targetId, targetType, value) =>
  api.post('/api/posts/vote', { targetId, targetType, value });
export const fetchComments = (postId) => api.get(`/api/posts/${postId}/comments`);
export const recordShare = (id) => api.post(`/api/posts/${id}/share`);
export const toggleSave = (id) => api.post(`/api/posts/${id}/save`);
export const fetchSavedPosts = () => api.get('/api/posts/saved');

// ─── Bi-monthly "Top Dreams" (curated Top 5 per 2-month period + AI review) ──
export const fetchTopDreams = (periodKey) =>
  api.get(periodKey ? `/api/top/${periodKey}` : '/api/top');
export const fetchTopPeriods = () => api.get('/api/top/periods');
export const createComment = (postId, body, parentCommentId = null, anonymous = false) =>
  api.post(`/api/posts/${postId}/comments`, { body, parentCommentId, anonymous });

// Feeds — Phase 1 Following (cursor) + Phase 2/3 For You
export const getFollowingFeed = (cursor) =>
  api.get(`/api/dreams/following${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`);

export const getForYouFeed = () =>
  api.get('/api/dreams/foryou');

// Phase 2 signals
export const dreamtThis = (dreamId) =>
  api.post(`/api/dreams/${dreamId}/dreamt`);

export const recordPlay = (dreamId, fraction) =>
  api.post(`/api/dreams/${dreamId}/play`, { fraction });

export const markDreamsSeen = (ids) =>
  api.post('/api/dreams/seen', { ids });

export const getMatches = () =>
  api.get('/api/dreams/matches');

export const getWorldMap = () =>
  api.get('/api/dreams/worldmap');

// Live map (24h pins + accepted-connection arcs)
export const getDreamMap = () =>
  api.get('/api/dreams/map');

// Dream connections (>=90% mutual match)
export const getConnections = () =>
  api.get('/api/connections');

export const respondConnection = (id, accept) =>
  api.post(`/api/connections/${id}/respond`, { accept });

export const deleteDream = (dreamId) =>
  api.delete(`/api/dreams/${dreamId}`);

// Publish a private draft after review; body carries the final visibility
// ({ anonymous, lat, lng }) chosen on the review screen.
export const publishDream = (dreamId, body = {}) =>
  api.post(`/api/dreams/${dreamId}/publish`, body);

// Edit title/description. `regenerateImage: true` makes a new AI visual and
// costs the same as generating one in the composer.
export const updateDream = (dreamId, body) =>
  api.put(`/api/dreams/${dreamId}`, body);

export const deleteComment = (commentId) =>
  api.delete(`/api/posts/comments/${commentId}`);

export const likeDream = (dreamId) =>
  api.post(`/api/dreams/${dreamId}/like`);

export const commentDream = (dreamId, content) =>
  api.post(`/api/dreams/${dreamId}/comment`, { content });

export const getComments = (dreamId) =>
  api.get(`/api/dreams/${dreamId}/comments`);

export const reportComment = (commentId, reason) =>
  api.post(`/api/dreams/comment/${commentId}/report`, { reason });

// Users
export const getProfile = (username) =>
  api.get(`/api/users/profile/${username}`);

export const searchUsers = (q) =>
  api.get(`/api/users/search?q=${encodeURIComponent(q)}`);

export const searchDreams = (q) =>
  api.get(`/api/posts/search?q=${encodeURIComponent(q)}`);

export const getFollowers = (username) =>
  api.get(`/api/users/${encodeURIComponent(username)}/followers`);
export const getFollowing = (username) =>
  api.get(`/api/users/${encodeURIComponent(username)}/following`);

export const updateProfile = (data) =>
  api.put('/api/users/profile', data);

// Interests picked at signup — seed the cold-start For You ranker (same endpoint the web onboarding uses).
export const saveOnboarding = (interests) =>
  api.put('/api/users/onboarding', { interests });

export const getMe = () =>
  api.get('/api/users/me');

export const getUserSettings = () =>
  api.get('/api/users/settings');

export const getDreamReport = () =>
  api.get('/api/users/me/report');

export const updateUserSettings = (settings) =>
  api.put('/api/users/settings', settings);

export const getMyDreams = () =>
  api.get('/api/users/my-dreams');

export const uploadAvatar = (imageBase64) =>
  api.post('/api/users/upload-avatar', { imageBase64 }, { timeout: 30000 });

export const deleteAccount = () =>
  api.delete('/api/users/account');

// Account & security
export const changePassword = (currentPassword, newPassword) =>
  api.put('/api/users/password', { currentPassword, newPassword });
export const requestEmailChange = (newEmail, currentPassword) =>
  api.post('/api/users/email/request', { newEmail, currentPassword });
export const confirmEmailChange = (newEmail, otp) =>
  api.post('/api/users/email/confirm', { newEmail, otp });

// Notifications
export const getNotifications = () =>
  api.get('/api/notifications');

export const getUnreadCount = () =>
  api.get('/api/notifications/unread-count');

export const markAllRead = () =>
  api.put('/api/notifications/read-all');

export const followUser = (userId) =>
  api.post(`/api/notifications/follow/${userId}`);

export const getFollowStatus = (username) =>
  api.get(`/api/notifications/follow-status/${username}`);

export const registerPushToken = (token) =>
  api.post('/api/notifications/push-token', { token });

export const unregisterPushToken = () =>
  api.delete('/api/notifications/push-token');

// Moderation
export const reportDream = (dreamId, reason) =>
  api.post(`/api/dreams/${dreamId}/report`, { reason });

export const blockUser = (userId) =>
  api.post(`/api/users/${userId}/block`);

export const unblockUser = (userId) =>
  api.delete(`/api/users/${userId}/block`);

export const reportUser = (userId, reason) =>
  api.post(`/api/users/${userId}/report`, { reason });

// Reports the DM conversation, not just the person: the server snapshots the
// recent exchange onto the report so a moderator has something to judge.
export const reportConversation = (userId, category, reason) =>
  api.post(`/api/messages/${userId}/report`, { category, reason });

// Coins / wallet
export const getWallet = () => api.get('/api/coins/wallet');
export const getCoinPacks = () => api.get('/api/coins/packs');
export const getCoinPrices = () => api.get('/api/coins/prices');
export const getAiStatus = () => api.get('/api/coins/ai-status');
export const getCoinTransactions = (cursor = 0) => api.get(`/api/coins/transactions?cursor=${cursor}`);
// productId = coin_pack platform_product_id; token = store purchase token (server verifies it).
export const purchaseCoins = (productId, token) => api.post('/api/coins/purchase', { productId, token });
// Web (Razorpay) coin purchases
export const createRazorpayOrder = (packId) => api.post('/api/coins/razorpay/order', { packId });
export const verifyRazorpayPayment = (payload) => api.post('/api/coins/razorpay/verify', payload);
// Android can't sell coins in-app → mint a one-time link that opens the web coin
// store already signed in, then hand the payment off to Razorpay in the browser.
export const createCheckoutHandoff = (packId) => api.post('/api/coins/checkout-handoff', { packId });

// Trending
export const getTrending = () =>
  api.get('/api/dreams/trending');

// Messages
export const getConversations = () =>
  api.get('/api/messages/conversations');

export const getMessages = (userId) =>
  api.get(`/api/messages/${userId}`);

export const sendMessage = (userId, content) =>
  api.post(`/api/messages/${userId}`, { content });

export const deleteMessage = (userId, messageId) =>
  api.delete(`/api/messages/${userId}/${messageId}`);

export const clearChat = (userId) =>
  api.delete(`/api/messages/${userId}`);

// Message requests (a stranger's first DM must be accepted before it opens).
export const getMessageRequests = () => api.get('/api/messages/requests');
export const acceptMessageRequest = (userId) => api.post(`/api/messages/${userId}/accept`);
export const declineMessageRequest = (userId) => api.post(`/api/messages/${userId}/decline`);

// Conversation state
export const markThreadRead = (userId) => api.post(`/api/messages/${userId}/read`);
export const muteConversation = (userId, muted) => api.post(`/api/messages/${userId}/mute`, { muted });
export const deleteConversation = (userId) => api.delete(`/api/messages/${userId}?thread=1`);

// User-facing app feedback (feeds the admin panel)
export const submitRating = (rating, comment) =>
  api.post('/api/app/rating', { rating, comment });

export const submitBugReport = (title, description, email, device) =>
  api.post('/api/app/bug-report', { title, description, email, device });

export const submitFeatureRequest = (title, description, email) =>
  api.post('/api/app/bug-report', { title: `[Feature] ${title}`, description, email });

export const getSupportMessages = () =>
  api.get('/api/app/support');

export const sendSupportMessage = (body) =>
  api.post('/api/app/support', { body });
// "Talk to the team" — alerts staff a user is waiting, before any message.
export const requestSupport = () => api.post('/api/app/support/request');
// User ends their own chat (closes it for both, moves to history).
export const endSupportChat = () => api.post('/api/app/support/end');
// Previous (closed) conversations + one read-only past conversation.
export const getSupportSessions = () => api.get('/api/app/support/sessions');
export const getSupportSession = (id) => api.get(`/api/app/support/sessions/${id}`);

// Tier-1 assistant: answers from the server knowledge base without opening a ticket.
export const getSupportTopics = () =>
  api.get('/api/app/support/topics');

export const askSupport = (question) =>
  api.post('/api/app/support/ask', { question });

// ─── Admin ───────────────────────────────────────────────────────────────
export const adminMe = () => api.get('/api/admin/me');
export const admin2faSetup = () => api.post('/api/admin/2fa/setup');
export const admin2faEnable = (code) => api.post('/api/admin/2fa/enable', { code });
export const admin2faDisable = (code) => api.post('/api/admin/2fa/disable', { code });
export const adminUpdateProfile = (data) => api.put('/api/admin/profile', data);
export const adminChangePassword = (currentPassword, newPassword) =>
  api.post('/api/admin/profile/password', { currentPassword, newPassword });
// Management
export const adminGetUsers = (search = '', page = 1) =>
  api.get(`/api/admin/users?page=${page}${search ? `&search=${encodeURIComponent(search)}` : ''}`);
export const adminGetUser = (id) => api.get(`/api/admin/users/${id}`);
export const adminBanUser = (id, type, days, reason) =>
  api.post(`/api/admin/users/${id}/ban`, { type, days, reason });
export const adminUnbanUser = (id) => api.post(`/api/admin/users/${id}/unban`);
export const adminSetAiLimit = (id, limit) =>
  api.post(`/api/admin/users/${id}/ai-limit`, { limit });
export const adminUpdateUserCredentials = (id, data) =>
  api.put(`/api/admin/users/${id}/credentials`, data);
export const adminDeleteUser = (id) => api.delete(`/api/admin/users/${id}`);
export const adminServicesHealth = () => api.get('/api/admin/services-health');
export const adminServicesUsage = () => api.get('/api/admin/services-usage');
// Daily push campaigns (super-admin)
export const adminPushStats = () => api.get('/api/admin/push/stats');
export const adminPushCampaigns = () => api.get('/api/admin/push/campaigns');
export const adminPushCreate = (data) => api.post('/api/admin/push/campaigns', data);
export const adminPushUpdate = (id, data) => api.put(`/api/admin/push/campaigns/${id}`, data);
export const adminPushDelete = (id) => api.delete(`/api/admin/push/campaigns/${id}`);
export const adminPushSend = (id) => api.post(`/api/admin/push/campaigns/${id}/send`);
export const adminPushConfig = () => api.get('/api/admin/push/config');
export const adminPushSetConfig = (data) => api.put('/api/admin/push/config', data);
export const adminPushRuns = () => api.get('/api/admin/push/runs');
export const adminGetWallets = (search = '', page = 1) =>
  api.get(`/api/admin/wallets?page=${page}${search ? `&search=${encodeURIComponent(search)}` : ''}`);
export const adminGetUserWallet = (id) => api.get(`/api/admin/users/${id}/wallet`);
export const adminAdjustUserCoins = (id, amount, reason) => api.post(`/api/admin/users/${id}/coins`, { amount, reason });
export const adminCreateUser = (data) => api.post('/api/admin/users', data);
// Dashboard
export const adminDashboard = () => api.get('/api/admin/dashboard');
export const adminRevenue = () => api.get('/api/admin/revenue');
export const adminGetSettings = () => api.get('/api/admin/settings');
export const adminUpdateSettings = (settings) => api.put('/api/admin/settings', settings);
export const adminGetBugs = (status) =>
  api.get(`/api/admin/bugs${status ? `?status=${status}` : ''}`);
export const adminUpdateBug = (id, status) => api.put(`/api/admin/bugs/${id}`, { status });
// Analytics
export const adminAnalytics = () => api.get('/api/admin/analytics');
// Chat
export const adminSupportThreads = () => api.get('/api/admin/support/threads');
export const adminSupportThread = (userId) => api.get(`/api/admin/support/threads/${userId}`);
export const adminSupportReply = (userId, body) =>
  api.post(`/api/admin/support/threads/${userId}`, { body });
export const adminSupportAccept = (userId) =>
  api.post(`/api/admin/support/threads/${userId}/accept`);
export const adminSupportEnd = (userId) =>
  api.post(`/api/admin/support/threads/${userId}/end`);
export const adminStaffMessages = () => api.get('/api/admin/staff/messages');
export const adminStaffSend = (body) => api.post('/api/admin/staff/messages', { body });
// Moderation
export const adminGetReports = (status = 'pending', page = 1) => api.get(`/api/admin/reports?status=${status}&page=${page}`);
export const adminDismissReport = (id) => api.post(`/api/admin/reports/${id}/dismiss`);
export const adminRemoveReportedDream = (id) => api.post(`/api/admin/reports/${id}/remove-dream`);
export const adminRemoveReportedComment = (id) => api.post(`/api/admin/reports/${id}/remove-comment`);
export const adminRemoveAndBan = (id, banType = 'temp') => api.post(`/api/admin/reports/${id}/remove-and-ban`, { banType });
// Audit log
export const adminGetAudit = (search = '', page = 1) => api.get(`/api/admin/audit?search=${encodeURIComponent(search)}&page=${page}`);
// Staff management
export const adminGetStaff = () => api.get('/api/admin/staff');
export const adminCreateStaff = (data) => api.post('/api/admin/staff', data);
export const adminUpdateStaff = (id, data) => api.put(`/api/admin/staff/${id}`, data);
export const adminDeleteStaff = (id) => api.delete(`/api/admin/staff/${id}`);
// Internal staff chat + tasks
export const adminInternalContacts = () => api.get('/api/admin/internal/contacts');
export const adminInternalThreads = () => api.get('/api/admin/internal/threads');
export const adminInternalThread = (otherId) => api.get(`/api/admin/internal/${otherId}`);
export const adminInternalSend = (otherId, body, kind) => api.post(`/api/admin/internal/${otherId}`, { body, kind });
export const adminTaskDone = (msgId) => api.post(`/api/admin/internal/task/${msgId}/done`);
// Team reports (management -> admin)
export const adminSubmitStaffReport = (type, title, body) => api.post('/api/admin/staff-report', { type, title, body });
export const adminGetStaffReports = () => api.get('/api/admin/staff-reports');
export const adminUpdateStaffReport = (id, status) => api.put(`/api/admin/staff-reports/${id}`, { status });
// Broadcast
export const adminBroadcast = (title, message) => api.post('/api/admin/broadcast', { title, message });
export const adminGetBroadcasts = () => api.get('/api/admin/broadcasts');

// Legal
export const getPrivacyPolicy = () =>
  api.get('/api/legal/privacy');

export default api;
