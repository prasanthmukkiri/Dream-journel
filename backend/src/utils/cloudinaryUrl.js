// On-the-fly Cloudinary delivery transforms — the cheapest, biggest lever for
// bandwidth (Cloudinary's free tier is ~25GB/month of delivery).
//
//   f_auto  → serve AVIF/WebP to clients that support it (often 30-60% smaller
//             than the stored file) instead of always sending the same format.
//   q_auto  → drop quality to a perceptually-fine level.
//   c_limit,w_N → cap the delivered width for feeds/grids so a phone never
//             downloads a 1024px image to paint a 400px thumbnail.
//
// These are inserted into the URL path after `/upload/`; the stored original is
// untouched, and Cloudinary caches each variant at the edge. Non-Cloudinary
// URLs (dicebear avatars, external links) and already-transformed URLs are
// returned unchanged, so this is safe to apply broadly and idempotently.

const CLOUD_RE = /res\.cloudinary\.com\/[^/]+\/(image|video)\/upload\//;

const insert = (url, params) => {
  if (!url || typeof url !== 'string') return url;
  const m = url.match(CLOUD_RE);
  if (!m) return url; // not a Cloudinary delivery URL
  const idx = url.indexOf('/upload/') + '/upload/'.length;
  const rest = url.slice(idx);
  // Already has a transform segment (starts with letter+underscore like c_, f_, w_)?
  // Leave it alone so we never stack or fight an existing transform.
  if (/^[a-z]+_/.test(rest)) return url;
  return url.slice(0, idx) + params + '/' + rest;
};

// Full-size but format/quality optimized — for detail views. No downscale.
const optimize = (url) => insert(url, 'f_auto,q_auto');

// Downscaled thumbnail for feeds/grids. c_limit never upscales past the width.
const thumb = (url, width = 600) => insert(url, `c_limit,w_${width},f_auto,q_auto`);

module.exports = { optimize, thumb };
