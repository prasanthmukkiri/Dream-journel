# Mobile — parity status

Web ↔ Android parity is a hard rule (CLAUDE.md §3). Mobile app lives in `mobile/`.

## Done ✓
- **Legal pages** — Help & About open the new web pages
  (`hallune.pravshi.com/privacy` · `/terms`) via `WEB_URL`
  (`AboutScreen.js`, `HelpSupportScreen.js`).
- **Viewed profiles → month calendar** — `UserProfileScreen` renders the shared
  `DreamCalendar` (matches the own profile), not a flat list.
- **18+ age gate** — RegisterScreen + CompleteProfileScreen validate + cap the DOB
  picker (`mobile/src/utils/age.js`), matching web + the server gate.
- **Ethereal Luxe foundation** — Fraunces + Manrope, champagne accent, coin icon.

## Deferred — cosmetic polish (NOT launch blockers)
- **Register** — champagne eyebrow + Fraunces hero, like Login.
- **Profile** — champagne cover glint + conic aurora avatar ring (web has both).
- **World Map** — premium glass pill / controls / legend to match web.
- **Create / record** — Fraunces "generating" heading + aurora-lit AI reveal.
- **Wordmark gradient** — web "Hallune" is a magenta→pink gradient; mobile is a
  solid magenta Fraunces. True gradient text needs `@react-native-masked-view`
  (native module → dev-client rebuild) — avoid before launch.

## Web-only by design (do NOT port unless product decides to)
- **Guest browsing** — logged-out visitors browse the public feed, open dreams and
  profiles, and view the Dream World map on the **website**, with "Join Hallune"
  prompts on gated actions. The app requires an account (installing implies intent
  to sign up), so this stays web-only unless we add a preview mode later.
