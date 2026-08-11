# Mobile — pending parity

Web features shipped that still need an Android counterpart. Mobile app lives in
`mobile/` (Expo). Web ↔ Android parity is a hard rule (CLAUDE.md §3).

## To implement on mobile
- [x] **Legal pages.** _(done — commit 742f924; Help/About open the web pages.)_ Web now serves accurate Privacy / Terms / Legal at
  `hallune.pravshi.com/privacy · /terms · /legal` (DPDP‑aware, honest AI section,
  correct sub‑processors). Mobile's **Help** & **About** still open the OLD backend
  `/api/legal/*` HTML, which is outdated (mentions Twilio, min‑age 13, no DPDP).
  → Point the mobile Help/About legal links at the new web pages (in‑app browser),
  or build native legal screens from the same copy.
  Source of truth: `web/src/pages/Privacy.jsx`, `web/src/pages/Terms.jsx`.
- [x] **Viewed profiles → month calendar.** _(done — commit 742f924.)_ Web now shows *another* user's dreams as
  the month‑collage calendar (shared `web/src/components/DreamCalendar.jsx`),
  matching the own profile — not a flat list. Mobile `UserProfileScreen` still
  renders a flat `JournalCard` list (`mobile/src/screens/UserProfileScreen.js:230`);
  it already has `mobile/src/components/DreamCalendar.js` for the own profile —
  reuse that there so viewed profiles match.

## Deferred Ethereal Luxe polish (foundation is on mobile; bespoke touches pending)
- [ ] **Register** — champagne eyebrow + Fraunces hero, like Login.
- [ ] **Profile** — champagne cover glint + conic aurora avatar ring (web has both).
- [ ] **World Map** — premium glass pill / controls / legend to match web.
- [ ] **Create / record** — Fraunces "generating" heading + aurora‑lit AI reveal.
- [ ] **Wordmark gradient** — web "Hallune" is a magenta→pink gradient; mobile is a
  solid magenta Fraunces. True gradient text needs `@react-native-masked-view`
  (native module → dev‑client rebuild).

## Web‑only by design (do NOT port unless product decides to)
- **Guest browsing.** Logged‑out visitors can browse the public feed, open dreams
  and profiles, and view the Dream World map on the **website**, with a
  "Join Hallune" prompt on any gated action (like / save / comment / follow) and a
  "Join Hallune" gate on members‑only pages. The app requires an account
  (installing already implies intent to sign up), so this stays web‑only unless we
  choose to add a preview mode later.
