import { getI18nLang, locNum, locDate, locRelative, locMinutes, locBytes, translate } from './i18n.js';

export function faNum(value) {
  return locNum(value);
}
export function formatTime(sec) {
  let s = Number(sec);
  if (!Number.isFinite(s) || s < 0) s = 0;
  s = Math.floor(s);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return locNum(`${m}:${String(r).padStart(2, '0')}`);
}
export function formatCount(n) {
  const loc = getI18nLang() === 'en' ? 'en-US' : 'fa-IR';
  try {
    return locNum(Number(n || 0).toLocaleString(loc));
  } catch {
    return locNum(n);
  }
}
export function formatDate(iso) {
  return locDate(iso, getI18nLang());
}
export function formatDateTime(iso) {
  return locDate(iso, getI18nLang(), true);
}
export function formatRelative(iso) {
  return locRelative(iso, getI18nLang());
}
export function yearOf(iso) {
  if (!iso) return '';
  const y = new Date(iso).getFullYear();
  return Number.isFinite(y) ? locNum(y) : '';
}
export function isFreshRelease(iso, days = 30) {
  const ts = Date.parse(iso || '');
  return !!ts && Date.now() - ts < days * 24 * 60 * 60 * 1000;
}
export function cls(...parts) {
  return parts.filter(Boolean).join(' ');
}
export function cleanText(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\((?:feat|ft|with|from)[^)]*\)|\[(?:feat|ft)[^\]]*\]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
export function normKey(title, artist) {
  return `${cleanText(title)}|${cleanText(artist)}`;
}
export function formatDateOnly(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function formatMinutes(seconds) {
  return locMinutes(seconds, getI18nLang());
}
export function formatBytes(bytes) {
  return locBytes(bytes, getI18nLang());
}
export function num(value) {
  return locNum(value, getI18nLang());
}
export function tr(key, vars) {
  return translate(getI18nLang(), key, vars);
}

/** Deterministic, muted "album colour" from a seed string (soft dark header, never rainbow-bright). */
export function heroColor(seed) {
  const s = String(seed || 'cat-music');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return { hue, top: `hsl(${hue} 26% 27%)`, mid: `hsl(${hue} 20% 17%)`, soft: `hsla(${hue}, 30%, 30%, 0.32)` };
}
export function heroBg(seed) {
  const c = heroColor(seed);
  return `linear-gradient(180deg, ${c.top} 0%, ${c.mid} 44%, var(--bg) 100%)`;
}

export const APP_VERSION = '1.0.5';

/** Short vibration for taps (Android WebView / mobile browsers). Silent where unsupported. */
export function haptic(ms = 8) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(ms);
  } catch {
    /* ignore */
  }
}

export function prefersReducedMotion() {
  try {
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** True when the browser reports a cellular (metered) connection. Unknown = false (treated as Wi-Fi). */
export function isCellular() {
  try {
    const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (!c) return false;
    const t = String(c.type || '').toLowerCase();
    if (t === 'cellular') return true;
    if (t === 'wifi' || t === 'ethernet') return false;
    return !!c.saveData;
  } catch {
    return false;
  }
}

/** Is this element the visible one? (mini player vs. desktop bar both exist in the DOM). */
export function isVisibleEl(el) {
  try {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4 && getComputedStyle(el).visibility !== 'hidden';
  } catch {
    return false;
  }
}

/**
 * Open the now-playing screen with a shared-element "cover art expands" transition.
 * `sourceEl` is the mini/player-bar cover that is on screen. Falls back to a plain call.
 */
export function expandNowPlaying(sourceEl, open) {
  if (prefersReducedMotion() || typeof document === 'undefined' || !document.startViewTransition || !sourceEl) {
    open();
    return;
  }
  try {
    sourceEl.style.viewTransitionName = 'np-art';
    const tr = document.startViewTransition(() => {
      sourceEl.style.viewTransitionName = '';
      open();
    });
    if (tr && tr.finished && tr.finished.finally) tr.finished.finally(() => {
      sourceEl.style.viewTransitionName = '';
    });
  } catch {
    sourceEl.style.viewTransitionName = '';
    open();
  }
}
