// Hallune web API client — talks to the same backend as the mobile app.
// Production host comes from VITE_API_URL so moving/renaming the backend is a
// config change, not a code change. Falls back to the current Railway URL.
export const PROD_API_URL = import.meta.env.VITE_API_URL || 'https://api.pravshi.com';
// If VITE_API_URL is set, use it even under `vite dev` — this lets the local web
// run against the deployed Railway backend (no local backend needed). Unset
// VITE_API_URL in web/.env to go back to a local backend on :5000.
const BASE_URL = import.meta.env.VITE_API_URL
  ? PROD_API_URL
  : (import.meta.env.DEV ? `${window.location.protocol}//${window.location.hostname}:5000` : PROD_API_URL);

const TOKEN_KEY = 'echo_token';
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

export const getStoredUser = () => {
  try { return JSON.parse(localStorage.getItem('echo_user') || 'null'); } catch { return null; }
};
export const setStoredUser = (u) => localStorage.setItem('echo_user', JSON.stringify(u || null));

// A social-signup (Google) or phone user is created without the required profile
// fields. Until they fill dob/sex/country we force them through /complete-profile.
export const needsProfileCompletion = (u) => !!u && (!u.dob || !u.sex || !u.country);

// Single-flight refresh: concurrent 401s share ONE /auth/refresh call so
// refresh-token rotation doesn't invalidate the cookie for the others
// (mirrors the mobile app's axios interceptor — keeps a web session alive
// for the full 30 days instead of dying when the 1h access token expires).
let refreshPromise = null;
function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = fetch(`${BASE_URL}/api/auth/refresh`, {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('refresh failed');
        const data = await res.json();
        if (data.accessToken) setToken(data.accessToken);
        return data.accessToken;
      })
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

async function request(path, { method = 'GET', body, auth = true, _retry = false } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth && getToken()) headers.Authorization = `Bearer ${getToken()}`;
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    credentials: 'include',
    body: body ? JSON.stringify(body) : undefined,
  });

  // Access token expired → refresh once (via the httpOnly cookie) and retry.
  if (res.status === 401 && auth && !_retry) {
    try {
      await refreshAccessToken();
      return request(path, { method, body, auth, _retry: true });
    } catch {
      clearToken();
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('echo:logout'));
    }
  }

  const data = await res.json().catch(() => ({}));
  // App-wide maintenance: while an admin has maintenance / app-off on, every
  // content route returns 503 { maintenance:true }. Broadcast it so a single
  // top-level screen can show the message instead of every page erroring out.
  if (res.status === 503 && data.maintenance && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('hallune:maintenance', { detail: data.error || '' }));
  }
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const API_BASE_URL = BASE_URL;

export const api = {
  // Auth
  login: (email, password, totpCode, adminOtp) => request('/api/auth/login', { method: 'POST', auth: false, body: { email, password, ...(totpCode ? { totpCode } : {}), ...(adminOtp ? { adminOtp } : {}) } }),
  register: (data) => request('/api/auth/register', { method: 'POST', auth: false, body: data }),
  sendEmailOtp: (email) => request('/api/auth/send-email-otp', { method: 'POST', auth: false, body: { email } }),
  verifyEmailOtp: (email, otp) => request('/api/auth/verify-email-otp', { method: 'POST', auth: false, body: { email, otp } }),
  sendPhoneOtp: (phone) => request('/api/auth/send-otp', { method: 'POST', auth: false, body: { phone } }),
  verifyPhoneOtp: (phone, otp) => request('/api/auth/verify-otp', { method: 'POST', auth: false, body: { phone, otp } }),
  checkUsername: (username) => request(`/api/auth/check-username/${encodeURIComponent(username)}`, { auth: false }),
  forgotPassword: (email) => request('/api/auth/forgot-password', { method: 'POST', auth: false, body: { email } }),
  resetPassword: (email, otp, newPassword) => request('/api/auth/reset-password', { method: 'POST', auth: false, body: { email, otp, newPassword } }),
  // Google: mode 'register' both signs in existing users and creates new ones.
  loginGoogle: (idToken, mode = 'register') => request('/api/auth/google', { method: 'POST', auth: false, body: { idToken, mode } }),
  // Exchange a one-time mobile coin-checkout token for a web session (see /pay).
  handoffExchange: (token) => request('/api/auth/handoff', { method: 'POST', auth: false, body: { token } }),
  logout: () => request('/api/auth/logout', { method: 'POST', auth: false }),
  me: () => request('/api/users/me'),
  dreamReport: () => request('/api/users/me/report'),
  saveOnboarding: (interests) => request('/api/users/onboarding', { method: 'PUT', body: { interests } }),
  // Account & security
  changePassword: (currentPassword, newPassword) => request('/api/users/password', { method: 'PUT', body: { currentPassword, newPassword } }),
  requestEmailChange: (newEmail, currentPassword) => request('/api/users/email/request', { method: 'POST', body: { newEmail, currentPassword } }),
  confirmEmailChange: (newEmail, otp) => request('/api/users/email/confirm', { method: 'POST', body: { newEmail, otp } }),
  // Feed
  feed: (sort = 'hot', cursor = 0) => request(`/api/posts?sort=${sort}&cursor=${cursor ?? 0}`),
  post: (id) => request(`/api/posts/${id}`),
  comments: (id) => request(`/api/posts/${id}/comments`),
  addComment: (id, body, { anonymous = false, parentCommentId = null } = {}) => request(`/api/posts/${id}/comments`, { method: 'POST', body: { body, anonymous, ...(parentCommentId ? { parentCommentId } : {}) } }),
  deleteComment: (commentId) => request(`/api/posts/comments/${commentId}`, { method: 'DELETE' }),
  recordShare: (id) => request(`/api/posts/${id}/share`, { method: 'POST' }),
  vote: (targetId, targetType, value) => request('/api/posts/vote', { method: 'POST', body: { targetId, targetType, value } }),
  reportDream: (id, reason) => request(`/api/dreams/${id}/report`, { method: 'POST', body: { reason } }),
  reportComment: (id, reason) => request(`/api/dreams/comment/${id}/report`, { method: 'POST', body: { reason } }),
  top: () => request('/api/top'),
  topPeriods: () => request('/api/top/periods'),
  topPeriod: (key) => request(`/api/top/${key}`),
  // Create a dream (same contract as the mobile composer)
  createDream: (payload) => request('/api/posts', { method: 'POST', body: payload }),
  // Publish a private draft to the public feed (after the review step)
  publishDream: (id, body = {}) => request(`/api/dreams/${id}/publish`, { method: 'POST', body }),
  // Edit title/description; regenerateImage costs the same as a composer generation.
  updateDream: (id, body) => request(`/api/dreams/${id}`, { method: 'PUT', body }),
  aiStatus: () => request('/api/coins/ai-status'),
  // Coins / Razorpay
  coinPacks: () => request('/api/coins/packs'),
  coinPrices: () => request('/api/coins/prices'),
  transactions: (cursor = 0) => request(`/api/coins/transactions?cursor=${cursor}`),
  razorpayOrder: (packId) => request('/api/coins/razorpay/order', { method: 'POST', body: { packId } }),
  razorpayVerify: (data) => request('/api/coins/razorpay/verify', { method: 'POST', body: data }),
  // Web push
  pushVapid: () => request('/api/push/vapid'),
  pushSubscribe: (subscription) => request('/api/push/subscribe', { method: 'POST', body: { subscription } }),
  pushUnsubscribe: (endpoint) => request('/api/push/unsubscribe', { method: 'POST', body: { endpoint } }),
  // Profile
  profile: (username) => request(`/api/users/profile/${encodeURIComponent(username)}`),
  myDreams: () => request('/api/users/my-dreams'),
  deleteDream: (id) => request(`/api/dreams/${id}`, { method: 'DELETE' }),
  wallet: () => request('/api/coins/wallet'),
  unreadCount: () => request('/api/notifications/unread-count'),
  notifications: () => request('/api/notifications'),
  markAllRead: () => request('/api/notifications/read-all', { method: 'PUT' }),
  updateProfile: (data) => request('/api/users/profile', { method: 'PUT', body: data }),
  uploadAvatar: (imageBase64) => request('/api/users/upload-avatar', { method: 'POST', body: { imageBase64 } }),
  getSettings: () => request('/api/users/settings'),
  updateSettings: (settings) => request('/api/users/settings', { method: 'PUT', body: settings }),
  deleteAccount: () => request('/api/users/account', { method: 'DELETE' }),
  submitBugReport: (title, description, email, device) => request('/api/app/bug-report', { method: 'POST', body: { title, description, email, device } }),
  supportMessages: () => request('/api/app/support'),
  sendSupport: (body) => request('/api/app/support', { method: 'POST', body: { body } }),
  // "Talk to the team" — alerts staff a user is waiting, before any message.
  supportRequest: () => request('/api/app/support/request', { method: 'POST' }),
  // User ends their own chat (closes it for both, moves to history).
  supportEndChat: () => request('/api/app/support/end', { method: 'POST' }),
  // Previous (closed) conversations + one read-only past conversation.
  supportSessions: () => request('/api/app/support/sessions'),
  supportSession: (id) => request(`/api/app/support/sessions/${encodeURIComponent(id)}`),
  // Tier-1 assistant: answers from the server knowledge base without opening a ticket.
  supportTopics: () => request('/api/app/support/topics'),
  supportAsk: (question) => request('/api/app/support/ask', { method: 'POST', body: { question } }),
  submitFeatureRequest: (title, description, email) => request('/api/app/bug-report', { method: 'POST', body: { title: `[Feature] ${title}`, description, email } }),
  // Search
  searchUsers: (q) => request(`/api/users/search?q=${encodeURIComponent(q)}`),
  searchDreams: (q) => request(`/api/posts/search?q=${encodeURIComponent(q)}`),
  // Social graph
  followStatus: (username) => request(`/api/notifications/follow-status/${encodeURIComponent(username)}`),
  toggleFollow: (userId) => request(`/api/notifications/follow/${userId}`, { method: 'POST' }),
  followers: (username) => request(`/api/users/${encodeURIComponent(username)}/followers`),
  following: (username) => request(`/api/users/${encodeURIComponent(username)}/following`),
  connections: () => request('/api/connections'),
  respondConnection: (id, accept) => request(`/api/connections/${id}/respond`, { method: 'POST', body: { accept } }),
  // Saved
  toggleSave: (id) => request(`/api/posts/${id}/save`, { method: 'POST' }),
  savedPosts: () => request('/api/posts/saved'),
  // Feed variants
  trending: () => request('/api/dreams/trending'),
  forYou: (cursor) => request(`/api/dreams/foryou${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`),
  followingFeed: (cursor) => request(`/api/dreams/following${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`),
  worldMap: () => request('/api/dreams/worldmap'),
  dreamMap: () => request('/api/dreams/map'),
  // Dream reactions
  dreamt: (id) => request(`/api/dreams/${id}/dreamt`, { method: 'POST' }),
  // Matches
  matches: () => request('/api/dreams/matches'),
  // Messages
  conversations: () => request('/api/messages/conversations'),
  messageRequests: () => request('/api/messages/requests'),
  messagesWith: (userId) => request(`/api/messages/${userId}`),
  sendMessage: (userId, content) => request(`/api/messages/${userId}`, { method: 'POST', body: { content } }),
  acceptRequest: (userId) => request(`/api/messages/${userId}/accept`, { method: 'POST' }),
  declineRequest: (userId) => request(`/api/messages/${userId}/decline`, { method: 'POST' }),
  markRead: (userId) => request(`/api/messages/${userId}/read`, { method: 'POST' }),
  muteConversation: (userId, muted) => request(`/api/messages/${userId}/mute`, { method: 'POST', body: { muted } }),
  clearChat: (userId, thread = false) => request(`/api/messages/${userId}${thread ? '?thread=1' : ''}`, { method: 'DELETE' }),
  deleteMessage: (userId, messageId) => request(`/api/messages/${userId}/${messageId}`, { method: 'DELETE' }),
  // Moderation
  blockUser: (userId) => request(`/api/users/${userId}/block`, { method: 'POST' }),
  reportUser: (userId, reason) => request(`/api/users/${userId}/report`, { method: 'POST', body: { reason } }),
  // Reports the DM conversation, not just the person: the server snapshots the
  // recent exchange onto the report so a moderator has something to judge.
  reportConversation: (userId, category, reason) =>
    request(`/api/messages/${userId}/report`, { method: 'POST', body: { category, reason } }),
  raw: request,
};
