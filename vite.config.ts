import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Must match the repository name, because GitHub Pages serves the app from /<repo>/.
  base: '/solar-system-sandbox/',
  // Three.js alone is over Vite's default 500 kB warning.
  build: { chunkSizeWarningLimit: 900 },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000 },
});
