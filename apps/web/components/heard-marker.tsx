'use client';

import { useState } from 'react';

/**
 * The answer the magician heard, set down on the spread like a dealer's marker: Yes in black,
 * No in red. It stays for a beat, then lifts away as the next spread gathers.
 */
export function HeardMarker({ heard }: { heard: boolean | undefined }) {
  // Keeps the last answer while it lifts away, so it never fades out blank.
  const [last, setLast] = useState(heard);
  if (heard !== undefined && heard !== last) setLast(heard);
  if (last === undefined) return null;
  const word = last ? 'Yes' : 'No';
  return (
    <div className="heard-layer" data-away={heard === undefined || undefined}>
      <div key={word} className="heard-marker" data-answer={last ? 'yes' : 'no'}>
        <span className="heard-word">{word}</span>
      </div>
      <p className="sr-only" role="status">
        {heard === undefined ? '' : `The magician heard ${word.toLowerCase()}`}
      </p>
    </div>
  );
}
