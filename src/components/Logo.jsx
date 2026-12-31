import React from 'react';
import { usePlayer } from '../lib/store.jsx';

/** Cat Music mark: headphones + cat with a music note, drawn with the current accent colours. */
export default function Logo({ size = 32, withText = true }) {
  const { t } = usePlayer();
  return (
    <span className="logo">
      <svg className="logo-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <defs>
          <linearGradient id="cm-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--accent2, #1ed760)" />
            <stop offset="1" stopColor="var(--accent, #1DB954)" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="18" fill="#1f1f1f" />
        <path d="M17 31 L15 14 L27 22 Q32 20 37 22 L49 14 L47 31 Q51 37 50 42 Q47 53 32 53 Q17 53 14 42 Q13 37 17 31 Z" fill="url(#cm-grad)" />
        <circle cx="25" cy="37" r="2.6" fill="#121212" />
        <circle cx="39" cy="37" r="2.6" fill="#121212" />
        <path d="M29 44 Q32 46.6 35 44" stroke="#121212" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <path d="M11 38 Q9 12 32 9 Q55 12 53 38" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" />
        <rect x="6" y="33" width="8" height="14" rx="4" fill="#fff" />
        <rect x="50" y="33" width="8" height="14" rx="4" fill="#fff" />
        <path d="M56 12 L56 4 M56 4 Q62 4 61 9" stroke="var(--accent2, #1ed760)" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      </svg>
      {withText && <span className="logo-text">{t('app.name')}</span>}
    </span>
  );
}
