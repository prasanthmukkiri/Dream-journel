import React from 'react';

// The React twin of the splash baked into index.html (styles: `.boot` in
// styles.css). Shown while a route's chunk or the session check is loading, so
// the static splash hands over to an identical frame instead of a spinner.
export default function BootSplash() {
  return (
    <div className="boot" role="status" aria-label="Loading Hallune">
      <div className="boot-word">Hallune</div>
      <div className="boot-loader" />
    </div>
  );
}
