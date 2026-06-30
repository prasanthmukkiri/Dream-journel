// Native (Android/iOS): no frame — the app fills the device screen.
// A WebFrame.web.js sibling provides the desktop "centered device" look on web.
import React from 'react';
export default function WebFrame({ children }) {
  return <>{children}</>;
}
