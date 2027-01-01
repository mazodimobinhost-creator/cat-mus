import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/figtree/400.css';
import '@fontsource/figtree/500.css';
import '@fontsource/figtree/600.css';
import '@fontsource/figtree/700.css';
import '@fontsource/figtree/800.css';
import '@fontsource/vazirmatn/400.css';
import '@fontsource/vazirmatn/500.css';
import '@fontsource/vazirmatn/700.css';
import '@fontsource/vazirmatn/900.css';
import './styles.css';
import './styles-v103.css';
import App from './App.jsx';
import { PlayerProvider } from './lib/store.jsx';
import { applyTheme } from './lib/themes.js';
import { setI18nLang } from './lib/i18n.js';

// Apply the saved theme and language before the first paint (no flash of the wrong theme/direction).
try {
  const raw = JSON.parse(localStorage.getItem('catmusic.settings.v1') || '{}');
  applyTheme(raw.theme || 'dark', raw.accent || 'green');
  setI18nLang(raw.lang === 'en' ? 'en' : 'fa');
} catch {
  applyTheme('dark', 'green');
  setI18nLang('fa');
}

createRoot(document.getElementById('root')).render(
  <PlayerProvider>
    <App />
  </PlayerProvider>
);

// PWA: register the service worker (offline shell + manifest come from /public). Not in the single-file build.
if ('serviceWorker' in navigator && import.meta.env.PROD && typeof __CAT_SINGLE__ === 'undefined') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
