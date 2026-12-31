import { defineConfig } from '@playwright/test';

// Browser tests of the built page. Run `npm run build` first.
export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: 'http://localhost:4173/solar-system-sandbox/',
    viewport: { width: 1280, height: 800 },
    // Draw in software, so WebGL 2 works on machines without a graphics chip.
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: { command: 'npm run preview -- --port 4173 --strictPort', port: 4173, reuseExistingServer: !process.env.CI },
});
