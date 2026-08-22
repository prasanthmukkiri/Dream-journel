// Dream Map pins are public and sit next to a username, and dreams get recorded
// at home, in bed, in the middle of the night. A raw GPS fix is therefore a home
// address. Coordinates are coarsened to roughly a kilometre BEFORE they are
// stored, so the precise position is never persisted at all - not in the row, not
// in a backup, not behind an admin screen.
//
// Rounding rather than a random offset is deliberate. A per-dream random jitter
// averages out: post ten dreams from the same bedroom and the mean converges on
// the real spot. Rounding always lands on the same grid point, so it leaks no
// more from ten dreams than from one.
//
// 0.01 degrees is ~1.1 km of latitude, and less of longitude away from the
// equator - enough to place someone in their neighbourhood, not at their door.
const PLACES = 2;

// Returns null for anything that isn't a usable number, so callers can pass
// straight through from req.body without pre-checking.
function coarsen(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Number(n.toFixed(PLACES));
}

module.exports = { coarsen, PLACES };
