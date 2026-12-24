import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      // Set AIDMP_API_PROXY to point the dev server at another API (default: the local API on port 4000).
      '/api': { target: process.env.AIDMP_API_PROXY ?? 'http://localhost:4000', changeOrigin: true },
    },
  },
});
