import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Hosted build (served by the Express server in server/). `vite.single.config.js` builds the single-file app.
export default defineConfig({
  plugins: [react()],
  define: {
    __CAT_SINGLE__: 'false',
    __CAT_RELAY__: JSON.stringify(process.env.CAT_RELAY_URL || ''),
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
