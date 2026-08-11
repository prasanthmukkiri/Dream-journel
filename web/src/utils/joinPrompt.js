// Ask a logged-out guest to join, from anywhere. A single top-level <JoinModal>
// listens for this event and shows the "Join Hallune" prompt — so a tapped
// like / save / comment / follow invites them in instead of yanking them to the
// login page. `reason` finishes the sentence "Create a free account to …".
export const promptJoin = (reason = 'do that') =>
  window.dispatchEvent(new CustomEvent('hallune:join', { detail: reason }));
