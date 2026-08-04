// Hallune Admin API client — talks to /api/admin/* with the admin JWT.
// Separate token from the consumer app so an admin session and a user session
// never collide. Admin tokens last 8h and do not auto-refresh (re-login).
// Same backend as the consumer app — see VITE_API_URL in web/.env.
// If VITE_API_URL is set, use it even under `vite dev` (local web -> deployed backend).
const BASE_URL = import.meta.env.VITE_API_URL
  || (import.meta.env.DEV ? `${window.location.protocol}//${window.location.hostname}:5000` : 'https://api.pravshi.com');

const TKEY = 'echo_admin_token';
export const getAdminToken = () => localStorage.getItem(TKEY);
export const setAdminToken = (t) => (t ? localStorage.setItem(TKEY, t) : localStorage.removeItem(TKEY));
export const getStoredAdmin = () => { try { return JSON.parse(localStorage.getItem('echo_admin') || 'null'); } catch { return null; } };
export const setStoredAdmin = (a) => localStorage.setItem('echo_admin', JSON.stringify(a || null));
export const clearAdmin = () => { localStorage.removeItem(TKEY); localStorage.removeItem('echo_admin'); };

async function req(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth && getAdminToken()) headers.Authorization = `Bearer ${getAdminToken()}`;
  const res = await fetch(`${BASE_URL}${path}`, { method, headers, credentials: 'include', body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && auth) {
    clearAdmin();
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('echo:admin-logout'));
  }
  if (!res.ok) { const e = new Error(data.error || `Request failed (${res.status})`); e.status = res.status; e.data = data; throw e; }
  return data;
}

export const ADMIN_BASE_URL = BASE_URL;

export const adminApi = {
  login: (email, password, totpCode) => req('/api/auth/login', { method: 'POST', auth: false, body: { email, password, ...(totpCode ? { totpCode } : {}) } }),
  me: () => req('/api/admin/me'),
  dashboard: () => req('/api/admin/dashboard'),
  overview: () => req('/api/admin/overview'),
  globalSearch: (q) => req(`/api/admin/search?q=${encodeURIComponent(q)}`),
  // Dreams (content management)
  dreams: (page = 1, search = '', filter = 'all') => req(`/api/admin/dreams?page=${page}&filter=${filter}${search ? `&search=${encodeURIComponent(search)}` : ''}`),
  setDreamVisibility: (id, isPublic) => req(`/api/admin/dreams/${id}/visibility`, { method: 'PUT', body: { isPublic } }),
  deleteDream: (id) => req(`/api/admin/dreams/${id}`, { method: 'DELETE' }),
  analytics: () => req('/api/admin/analytics'),
  revenue: () => req('/api/admin/revenue'),
  servicesHealth: () => req('/api/admin/services-health'),
  servicesUsage: (refresh = false) => req(`/api/admin/services-usage${refresh ? '?refresh=1' : ''}`),
  // Users
  users: (page = 1, search = '') => req(`/api/admin/users?page=${page}${search ? `&search=${encodeURIComponent(search)}` : ''}`),
  user: (id) => req(`/api/admin/users/${id}`),
  banUser: (id, payload) => req(`/api/admin/users/${id}/ban`, { method: 'POST', body: payload }),
  unbanUser: (id) => req(`/api/admin/users/${id}/unban`, { method: 'POST' }),
  setAiLimit: (id, limit) => req(`/api/admin/users/${id}/ai-limit`, { method: 'POST', body: { limit } }),
  updateCredentials: (id, payload) => req(`/api/admin/users/${id}/credentials`, { method: 'PUT', body: payload }),
  deleteUser: (id) => req(`/api/admin/users/${id}`, { method: 'DELETE' }),
  createUser: (payload) => req('/api/admin/users', { method: 'POST', body: payload }),
  // Coins / wallets
  wallets: (page = 1, search = '') => req(`/api/admin/wallets?page=${page}${search ? `&search=${encodeURIComponent(search)}` : ''}`),
  userWallet: (id) => req(`/api/admin/users/${id}/wallet`),
  adjustCoins: (id, amount, reason) => req(`/api/admin/users/${id}/coins`, { method: 'POST', body: { amount, reason } }),
  // Moderation
  reports: (status = 'pending', page = 1) => req(`/api/admin/reports?status=${status}&page=${page}`),
  dismissReport: (id) => req(`/api/admin/reports/${id}/dismiss`, { method: 'POST' }),
  removeDream: (id) => req(`/api/admin/reports/${id}/remove-dream`, { method: 'POST' }),
  removeComment: (id) => req(`/api/admin/reports/${id}/remove-comment`, { method: 'POST' }),
  removeAndBan: (id, payload) => req(`/api/admin/reports/${id}/remove-and-ban`, { method: 'POST', body: payload }),
  // Bugs / support
  bugs: (status) => req(`/api/admin/bugs${status ? `?status=${status}` : ''}`),
  updateBug: (id, status) => req(`/api/admin/bugs/${id}`, { method: 'PUT', body: { status } }),
  supportThreads: () => req('/api/admin/support/threads'),
  // Knowledge base — what the support assistant is allowed to say.
  kbList: () => req('/api/admin/kb'),
  kbGaps: (days = 30) => req(`/api/admin/kb/gaps?days=${days}`),
  kbCreate: (body) => req('/api/admin/kb', { method: 'POST', body }),
  kbUpdate: (id, body) => req(`/api/admin/kb/${id}`, { method: 'PUT', body }),
  kbRetire: (id) => req(`/api/admin/kb/${id}`, { method: 'DELETE' }),
  supportThread: (userId) => req(`/api/admin/support/threads/${userId}`),
  replySupport: (userId, body) => req(`/api/admin/support/threads/${userId}`, { method: 'POST', body: { body } }),
  acceptSupport: (userId) => req(`/api/admin/support/threads/${userId}/accept`, { method: 'POST' }),
  endSupport: (userId) => req(`/api/admin/support/threads/${userId}/end`, { method: 'POST' }),
  // Per-user history — a user's past (closed) conversations + one session read-only.
  supportUserSessions: (userId) => req(`/api/admin/support/threads/${userId}/sessions`),
  supportSessionMessages: (sessionId) => req(`/api/admin/support/session/${sessionId}`),
  // Notifications / push
  broadcast: (payload) => req('/api/admin/broadcast', { method: 'POST', body: payload }),
  broadcasts: () => req('/api/admin/broadcasts'),
  pushStats: () => req('/api/admin/push/stats'),
  pushCampaigns: () => req('/api/admin/push/campaigns'),
  createCampaign: (payload) => req('/api/admin/push/campaigns', { method: 'POST', body: payload }),
  sendCampaign: (id) => req(`/api/admin/push/campaigns/${id}/send`, { method: 'POST' }),
  deleteCampaign: (id) => req(`/api/admin/push/campaigns/${id}`, { method: 'DELETE' }),
  pushConfig: () => req('/api/admin/push/config'),
  updatePushConfig: (payload) => req('/api/admin/push/config', { method: 'PUT', body: payload }),
  // Staff / roles
  staff: () => req('/api/admin/staff'),
  createStaff: (payload) => req('/api/admin/staff', { method: 'POST', body: payload }),
  updateStaff: (id, payload) => req(`/api/admin/staff/${id}`, { method: 'PUT', body: payload }),
  deleteStaff: (id) => req(`/api/admin/staff/${id}`, { method: 'DELETE' }),
  // Coin economy (packs, spend prices, new-user bonus)
  coinConfig: () => req('/api/admin/coin-config'),
  setSignupBonus: (amount) => req('/api/admin/coin-config/bonus', { method: 'PUT', body: { amount } }),
  setSpendPrices: (payload) => req('/api/admin/coin-config/prices', { method: 'PUT', body: payload }),
  updatePack: (id, payload) => req(`/api/admin/coin-packs/${id}`, { method: 'PUT', body: payload }),
  createPack: (payload) => req('/api/admin/coin-packs', { method: 'POST', body: payload }),
  deletePack: (id) => req(`/api/admin/coin-packs/${id}`, { method: 'DELETE' }),
  // Settings / audit
  settings: () => req('/api/admin/settings'),
  updateSettings: (payload) => req('/api/admin/settings', { method: 'PUT', body: payload }),
  audit: (search = '') => req(`/api/admin/audit${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  // Security (2FA)
  setup2fa: () => req('/api/admin/2fa/setup', { method: 'POST' }),
  enable2fa: (code) => req('/api/admin/2fa/enable', { method: 'POST', body: { code } }),
  disable2fa: (code) => req('/api/admin/2fa/disable', { method: 'POST', body: { code } }),
  // Admin's own credentials
  updateProfile: (payload) => req('/api/admin/profile', { method: 'PUT', body: payload }),
  changePassword: (currentPassword, newPassword) => req('/api/admin/profile/password', { method: 'POST', body: { currentPassword, newPassword } }),
};
