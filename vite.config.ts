import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // GitHub Pages serves the site from /Tradeengine/; the deploy workflow sets BASE_PATH.
  base: process.env.BASE_PATH || '/',
  server: {
    port: 3000,
    host: true,
    proxy: {
      '/api/yahoo': {
        target: 'https://query1.finance.yahoo.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/yahoo/, ''),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      },
      // TradeEngine backend (backend/, FastAPI on :8000). Listed after /api/yahoo so that one wins.
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: false,
      }
    }
  }
});
