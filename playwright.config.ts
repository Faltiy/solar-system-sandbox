import { defineConfig } from '@playwright/test';

// Browser tests of the built page. Run `npm run build` first.
const port = Number(process.env.PORT ?? 4173);

export default defineConfig({
  testDir: 'tests/browser',
  // Drawing in software can take a few tenths of a second per frame, and the camera glides for some 200 frames.
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: `http://localhost:${port}/solar-system-sandbox/`,
    viewport: { width: 1280, height: 800 },
    // Draw in software, so WebGL 2 works on machines without a graphics chip.
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: { command: `npm run preview -- --port ${port} --strictPort`, port, reuseExistingServer: !process.env.CI },
});
