// Reliable full-height layout on mobile. iOS Safari's `100dvh` is unreliable
// inside the app's `#root { zoom }` + position:fixed layers (it leaves a grey gap
// at the bottom of full-screen views like the Dream World map). window.innerHeight
// reports the *actual* visible viewport on every mobile browser, so we publish it
// as --win-h and the full-height CSS (--dvhx) reads it:
//   --dvhx: calc(var(--win-h, 100dvh) / 0.88)
// window.innerHeight is not affected by CSS `zoom`, so dividing by the zoom keeps
// the math correct.
function setWinH() {
  document.documentElement.style.setProperty('--win-h', `${window.innerHeight}px`);
}

export function initViewportHeight() {
  setWinH();
  // Fires on address-bar show/hide (iOS), keyboard, and window resize.
  window.addEventListener('resize', setWinH);
  // innerHeight isn't updated instantly on rotate — re-measure after it settles.
  window.addEventListener('orientationchange', () => setTimeout(setWinH, 150));
  // The most accurate signal on iOS Safari when available.
  if (window.visualViewport) window.visualViewport.addEventListener('resize', setWinH);
}
