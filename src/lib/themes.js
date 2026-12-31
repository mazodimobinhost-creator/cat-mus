// Themes + accent colours. Applied as data-theme on <html> and CSS variables for the accent.
// The default dark theme is the Spotify-style skin; the other themes stay as options.
export const THEMES = [
  { id: 'dark', swatch: ['#121212', '#1DB954', '#1ed760'] },
  { id: 'light', swatch: ['#f6f6f6', '#1DB954', '#00a04a'] },
  { id: 'midnight', swatch: ['#080d1c', '#3d6bff', '#7a5cff'] },
  { id: 'neon', swatch: ['#05050a', '#00f0ff', '#ff2bd6'] },
  { id: 'sunset', swatch: ['#1a0c14', '#ff7a45', '#ff3d8b'] },
  { id: 'ocean', swatch: ['#04141c', '#2ee6c8', '#3d8bff'] },
];

export const ACCENTS = [
  { id: 'green', a: '#1DB954', b: '#1ed760' },
  { id: 'orange', a: '#ff8a3d', b: '#ffb347' },
  { id: 'pink', a: '#ff4d8d', b: '#ff7ab0' },
  { id: 'violet', a: '#9b6bff', b: '#b794ff' },
  { id: 'cyan', a: '#2ee6d6', b: '#7af2e8' },
  { id: 'lime', a: '#a6e04d', b: '#c4f07a' },
  { id: 'gold', a: '#ffc857', b: '#ffdd8a' },
  { id: 'red', a: '#ff5c5c', b: '#ff8a8a' },
  { id: 'blue', a: '#4d8dff', b: '#84aeff' },
];

function rgba(hex, alpha) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export function applyTheme(themeId, accentId) {
  const theme = THEMES.find((t) => t.id === themeId) || THEMES[0];
  const acc = ACCENTS.find((a) => a.id === accentId) || ACCENTS[0];
  const el = document.documentElement;
  el.dataset.theme = theme.id;
  el.style.setProperty('--accent', acc.a);
  el.style.setProperty('--accent2', acc.b);
  el.style.setProperty('--accent-soft', rgba(acc.a, 0.16));
  el.style.setProperty('--grad-btn', `linear-gradient(135deg, ${acc.a}, ${acc.b})`);
  el.style.setProperty('--grad', `linear-gradient(135deg, ${acc.a} 0%, ${acc.b} 100%)`);
  el.style.setProperty('--grad-soft', `linear-gradient(135deg, ${rgba(acc.a, 0.18)}, ${rgba(acc.b, 0.15)})`);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme.swatch[0]);
}
