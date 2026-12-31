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

/** Deterministic "album colour" from a seed string (used for the soft gradient header). */
export function heroColor(seed) {
  const s = String(seed || 'cat-music');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return { hue, top: `hsl(${hue} 42% 36%)`, mid: `hsl(${hue} 26% 20%)`, soft: `hsla(${hue}, 42%, 36%, 0.35)` };
}
export function heroBg(seed) {
  const c = heroColor(seed);
  return `linear-gradient(180deg, ${c.top} 0%, color-mix(in srgb, ${c.top} 40%, var(--bg)) 42%, var(--bg) 100%)`;
}
