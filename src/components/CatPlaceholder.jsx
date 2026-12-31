import React from 'react';
import { usePlayer } from '../lib/store.jsx';

/** Cat-themed fallback cover, used only when a track has no artwork at all. */
export default function CatPlaceholder({ size = 96, className = '' }) {
  const { t } = usePlayer();
  return (
    <svg className={`cat-ph ${className}`} width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={t('app.name')}>
      <defs>
        <linearGradient id="cat-ph-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--accent, #1DB954)" />
          <stop offset="1" stopColor="var(--accent2, #1ed760)" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="8" fill="#282828" />
      <path d="M17 31 L15 14 L27 22 Q32 20 37 22 L49 14 L47 31 Q51 37 50 42 Q47 53 32 53 Q17 53 14 42 Q13 37 17 31 Z" fill="url(#cat-ph-g)" />
      <circle cx="25" cy="37" r="2.6" fill="#121212" />
      <circle cx="39" cy="37" r="2.6" fill="#121212" />
      <path d="M29 44 Q32 46.6 35 44" stroke="#121212" strokeWidth="2.2" fill="none" strokeLinecap="round" />
    </svg>
  );
}
