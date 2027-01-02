import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Default relay + server address baked into the single-file app (full tracks, artist pages,
// remixes, search). Override with CAT_RELAY_URL at build time; changeable later in Settings.
const DEFAULT_RELAY = 'https://repo-two-tawny-61.vercel.app';

// Single-file build: everything (CSS, JS, fonts, icons) is inlined into dist-single/cat-music.html
// and then copied to ./cat-music.html by scripts/build-single.mjs.
export default defineConfig({
  plugins: [react()],
  define: {
    __CAT_SINGLE__: 'true',
    __CAT_RELAY__: JSON.stringify(process.env.CAT_RELAY_URL || DEFAULT_RELAY),
  },
  base: './',
  build: {
    outDir: 'dist-single',
    emptyOutDir: true,
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    modulePreload: { polyfill: false },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
});
