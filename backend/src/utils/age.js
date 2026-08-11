// Minimum account age. India's Digital Personal Data Protection Act, 2023 treats
// anyone under 18 as a "child" whose data may only be processed with verifiable
// parental consent — which Hallune does not collect — so accounts are 18+.
const MIN_AGE = 18;

// Whole years old on a given DOB, or null if the DOB is missing/invalid.
function ageFromDob(dob) {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age -= 1;
  return age;
}

// True only when a valid DOB is present AND the person is at least MIN_AGE.
function isAdult(dob) {
  const age = ageFromDob(dob);
  return age != null && age >= MIN_AGE;
}

module.exports = { MIN_AGE, ageFromDob, isAdult };
