// Client-side age gate — mirrors backend/src/utils/age.js. The server is the
// source of truth; this is for UX (validate before submit, cap the date picker).
// DPDP Act: under-18s are children needing parental consent we don't collect.
export const MIN_AGE = 18;

// Whole years old on a DOB (YYYY-MM-DD), or null if missing/invalid.
export function ageFromDob(dob) {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age -= 1;
  return age;
}

export const isAdult = (dob) => {
  const a = ageFromDob(dob);
  return a != null && a >= MIN_AGE;
};

// The latest DOB that is still an adult — use as <input type="date" max>.
export function maxDob() {
  const d = new Date();
  d.setFullYear(d.getFullYear() - MIN_AGE);
  return d.toISOString().slice(0, 10);
}
