import React from 'react';

/**
 * Loading placeholders.
 *
 * CLAUDE.md §4 asks for a skeleton rather than a bare spinner, and the mobile
 * app already behaves this way through useCachedData. A spinner tells someone to
 * wait; a skeleton tells them what is arriving and reserves its space, so the
 * page does not jump when the data lands.
 *
 * Every placeholder is aria-hidden and the list carries one polite live label.
 * Announcing eight fake cards to a screen reader would be worse than a spinner.
 */

// One placeholder card: avatar, a name line, a shorter meta line, optional media.
export function SkeletonCard({ media = false, avatar = true }) {
  return (
    <div className="sk-card" aria-hidden="true">
      <div className="sk-row">
        {avatar && <div className="sk sk-circle" style={{ width: 38, height: 38 }} />}
        <div className="sk-lines">
          <div className="sk sk-text" style={{ width: '42%' }} />
          <div className="sk sk-text sk-sm" style={{ width: '26%' }} />
        </div>
      </div>
      {media && <div className="sk sk-media" />}
    </div>
  );
}

/**
 * A list of placeholder cards.
 *
 * `label` is what a screen reader hears instead of the cards — say what is
 * loading, in the same words the screen uses for the real thing.
 */
export default function SkeletonList({ count = 5, media = false, avatar = true, label = 'Loading…' }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      {Array.from({ length: count }, (_, i) => (
        <SkeletonCard key={i} media={media} avatar={avatar} />
      ))}
    </div>
  );
}
