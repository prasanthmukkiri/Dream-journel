# Hallune brand kit

Everything here is generated from one vector — the crescent in
`vector/hallune-mark.svg`, which is the same shape as `web/public/favicon.svg`.
Nothing is hand-drawn, so the files can't drift apart.

**The mark is a crescent because the name earns it: _Hallune_ ends in _lune_.**
Gradient violet → magenta → pink, with a single cyan spark where a dream catches.

---

## Setting up a social profile

| Platform | Profile picture | Banner / cover |
|---|---|---|
| **X / Twitter** | `avatar/avatar-400-x.png` | `banner/x-header-1500x500.png` |
| **Instagram** | `avatar/avatar-320-instagram.png` | — |
| **LinkedIn** (page) | `avatar/avatar-300-linkedin.png` | `banner/linkedin-cover-1128x376.png` |
| **Facebook** (page) | `avatar/avatar-170-facebook.png` | `banner/facebook-cover-820x312.png` |
| **YouTube** | `avatar/avatar-800-youtube.png` | `banner/youtube-banner-2560x1440.png` |
| **Discord** | `avatar/avatar-512-discord-play.png` | — |
| **Play Store** | `avatar/avatar-512-discord-play.png` | `banner/play-feature-graphic-1024x500.png` |
| Anything else | `avatar/avatar-1000.png` | — |

If a platform isn't listed, upload `avatar/avatar-1000.png` and let it downscale.

**Two things worth knowing when you upload:**

- Avatars sit on a **solid dark tile**, not transparency. Every platform crops
  avatars to a circle, and a transparent mark would float on whatever background
  the platform happens to use. The crescent is placed well inside the circle, so
  nothing gets clipped.
- The mark is nudged slightly up and right of dead centre. That's deliberate —
  the crescent's weight is bottom-left because the bite comes out of the top
  right, so mathematically centring it *looks* low.

---

## Files

```
vector/
  hallune-mark.svg              the mark, full colour — use this by default
  hallune-mark-white.svg        one colour, for dark backgrounds
  hallune-mark-ink.svg          one colour, for light backgrounds
  hallune-lockup-on-dark.svg    mark + wordmark, light text
  hallune-lockup-on-light.svg   mark + wordmark, dark text

avatar/     square profile pictures, solid dark tile
banner/     headers and covers, per platform
preview/    og-image-1200x630.png — what shows when a link is shared
```

Give anyone a vector file if you can (printers, press, merch) — it stays sharp
at any size. PNGs are only for places that won't take an SVG.

---

## Colours

| | Hex | Where |
|---|---|---|
| Ink | `#0b0a18` | backgrounds, avatar tiles |
| Violet | `#7c3aed` | gradient start |
| Magenta | `#d946ef` | gradient middle |
| Pink | `#ec4899` | gradient end |
| Cyan | `#22d3ee` | the spark — accent only, never a background |

The wordmark is set in **Fraunces** (600 weight, tight tracking). The lockup
SVGs name it with a serif fallback, so they'll look right on a machine that has
it and acceptable on one that doesn't. The PNG banners were rendered with a
substitute serif — if you need a banner set in real Fraunces, say so and it can
be re-cut.

---

## Regenerating

After any change to the mark, rebuild everything from the vector:

```bash
npm i --no-save sharp
node web/scripts/generate-icons.js     # favicon, app icons, splash, manifest icons
```

`sharp` is deliberately not a project dependency — this runs by hand, rarely.
