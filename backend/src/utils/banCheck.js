// Ban enforcement, shared by every path that issues a token.
//
// This used to exist only inside password login, which meant a banned user
// could sign straight back in with Google or phone OTP, and anyone holding a
// refresh cookie kept minting fresh access tokens for its full 30 days. Admin
// "remove and ban" therefore did not reliably remove anyone.
//
// authenticateToken deliberately never touches the database — adding a query
// per request would tax every endpoint to catch a rare event. So a ban takes
// hold at the moment the next token is issued, which makes every issuing path
// the right place to check, and caps the window at the 1h access-token life.
//
// Kept pure and free of `pool` so it can be unit tested. Lifting an elapsed
// temp ban is a separate, caller-side effect (see liftsOn).

/**
 * @returns {string|null} a message to show the user, or null if they may proceed.
 */
const banMessage = (user, now = Date.now()) => {
  if (!user) return null;

  if (user.account_status === 'perm_banned') {
    return 'This account has been permanently suspended.'
      + (user.ban_reason ? ` Reason: ${user.ban_reason}` : '');
  }

  if (user.account_status === 'temp_banned') {
    // No banned_until on a temp ban means we cannot tell when it ends. Treat
    // that as still serving rather than silently letting them in.
    if (!user.banned_until) return 'This account is suspended.';
    const until = new Date(user.banned_until).getTime();
    if (Number.isNaN(until)) return 'This account is suspended.';
    if (until > now) {
      return `Account suspended until ${new Date(user.banned_until).toISOString().slice(0, 10)}.`
        + (user.ban_reason ? ` Reason: ${user.ban_reason}` : '');
    }
  }

  return null;
};

/** True when a temp ban has run its course and the row should be cleared. */
const banHasElapsed = (user, now = Date.now()) =>
  !!user
  && user.account_status === 'temp_banned'
  && !!user.banned_until
  && !Number.isNaN(new Date(user.banned_until).getTime())
  && new Date(user.banned_until).getTime() <= now;

/** Columns every token-issuing query must select for the check to work. */
const BAN_COLUMNS = 'account_status, banned_until, ban_reason';

module.exports = { banMessage, banHasElapsed, BAN_COLUMNS };
