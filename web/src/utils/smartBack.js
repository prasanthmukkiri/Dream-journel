// A back action that can't dead-end. React Router (v6 BrowserRouter) tags each
// history entry with an `idx`; idx > 0 means there IS an earlier in-app entry we
// can safely pop to. idx === 0 means this is the first entry in the app's history
// — a deep link, or the entry right after a replace (e.g. login) — so popping
// would leave the site. In that case we go to a sensible parent instead.
//
// Usage: onClick={() => smartBack(navigate, '/settings')}
export function smartBack(navigate, fallback = '/') {
  const idx = window.history.state?.idx;
  if (typeof idx === 'number' && idx > 0) navigate(-1);
  else navigate(fallback, { replace: true });
}
