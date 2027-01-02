import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Default relay (full-track resolution + proxy). Override with CAT_RELAY_URL at build time;
// the user can also change it later in Settings.
const DEFAULT_RELAY = 'https://repo-two-tawny-61.vercel.app';

// Hosted build (served by the Express server in server/). `vite.single.config.js` builds the single-file app.
export default defineConfig({
  plugins: [react()],
  define: {
    __CAT_SINGLE__: 'false',
    __CAT_RELAY__: JSON.stringify(process.env.CAT_RELAY_URL || DEFAULT_RELAY),
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
