import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, host: true },
  // scripts/prerender.mjs reads the manifest to preload each prerendered page's
  // chunk and stylesheet, then deletes it from dist.
  build: { manifest: true },
});
