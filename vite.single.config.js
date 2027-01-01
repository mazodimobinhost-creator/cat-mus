import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Single-file build: everything (CSS, JS, fonts, icons) is inlined into dist-single/cat-music.html
// and then copied to ./cat-music.html by scripts/build-single.mjs.
export default defineConfig({
  plugins: [react()],
  define: {
    __CAT_SINGLE__: 'true',
    __CAT_RELAY__: JSON.stringify(process.env.CAT_RELAY_URL || ''),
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
