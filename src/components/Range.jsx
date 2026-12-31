import React from 'react';

/** Slim range input with a filled track. Always LTR so 0 is on the left. */
export default function Range({ value, max, onChange, step = 0.1, ariaLabel, className = '', disabled = false }) {
  const safeMax = max > 0 ? max : 100;
  const safeValue = Math.max(0, Math.min(Number(value) || 0, safeMax));
  const pct = (safeValue / safeMax) * 100;
  return (
    <input
      type="range"
      dir="ltr"
      className={`range ${className}`}
      min="0"
      max={safeMax}
      step={step}
      value={safeValue}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(e) => onChange(Number(e.target.value))}
      style={{ '--pct': `${pct}%` }}
    />
  );
}
