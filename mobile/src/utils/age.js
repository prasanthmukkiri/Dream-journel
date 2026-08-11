// Client-side age gate — mirrors backend/src/utils/age.js. Server is source of
// truth; this is for UX (validate before submit, cap the date picker). DPDP Act:
// under-18s are children needing parental consent Hallune doesn't collect.
export const MIN_AGE = 18;

// Whole years old on a DOB (Date or string), or null if missing/invalid.
export function ageFromDob(dob) {
  if (!dob) return null;
  const d = dob instanceof Date ? dob : new Date(dob);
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

// The latest DOB that is still an adult — use as DateTimePicker `maximumDate`.
export function maxDobDate() {
  const d = new Date();
  d.setFullYear(d.getFullYear() - MIN_AGE);
  return d;
}
