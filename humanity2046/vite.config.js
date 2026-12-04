import { defineConfig } from 'vite';

// base './' keeps every asset path relative, so the built site works from any
// folder or static host (GitHub Pages, Netlify, a USB key, an iframe preview).
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 900,
  },
  server: { host: true },
});
