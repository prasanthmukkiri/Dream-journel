// Username format rules — kept in sync with the backend (backend/src/utils/username.js)
// and mobile (mobile/src/utils/username.js). A handle is 5–20 chars of
// [a-z 0-9 _] and must contain at least one letter, so it can never be all
// numbers ("123456") or all symbols ("____").
export const USERNAME_MIN = 5;
export const USERNAME_MAX = 20;

/** Lowercase, strip disallowed characters, and cap length — for live input. */
export function sanitizeUsername(raw) {
  return String(raw || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, USERNAME_MAX);
}

/** Return a human-readable reason if invalid, or null if the handle is well-formed. */
export function validateUsername(raw) {
  const u = String(raw || '').trim();
  if (u.length < USERNAME_MIN) return `Username must be at least ${USERNAME_MIN} characters`;
  if (u.length > USERNAME_MAX) return `Username must be ${USERNAME_MAX} characters or fewer`;
  if (!/^[a-z0-9_]+$/.test(u)) return 'Use lowercase letters, numbers and underscores only';
  if (!/[a-z]/.test(u)) return 'Username must include at least one letter';
  return null;
}

/** Short helper line shown under the username field. */
export const USERNAME_HINT = '5–20 characters · letters, numbers & underscores · must include a letter';
