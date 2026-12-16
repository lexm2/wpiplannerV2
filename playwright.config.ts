import { defineConfig, devices } from '@playwright/test';

// A run given its own port starts its own server: reusing whatever answers on
// a shared port could silently test another checkout.
const port = Number(process.env.E2E_PORT ?? 3000);

// Firefox only: it is the one Playwright browser cached locally, so this
// avoids a Chromium download.
//
// Tests tagged @quick take one path through each core area, for
// `test:e2e:quick` while iterating; everything else waits for the full run.
export default defineConfig({
  testDir: './tests/e2e',
  // Underscore-prefixed specs are gitignored local scratch files.
  testIgnore: '**/_*.spec.ts',
  timeout: 120_000,
  // Whole spec files run side by side, each file's tests in order. Spreading
  // single tests over the workers too loaded the machine enough that tutorial
  // starts and filter-panel clicks timed out.
  fullyParallel: false,
  // Half the cores, and two on CI's small runners: enough for every Firefox,
  // the dev server and the timed tutorial steps to keep pace.
  workers: process.env.CI ? 2 : '50%',
  // tutorial-highlight is timing-sensitive and occasionally flakes on CI.
  // Locally, let the failure surface.
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${port}/wpiplannerV2/`,
    headless: true,
  },
  projects: [{ name: 'firefox', use: { ...devices['Desktop Firefox'] } }],
  webServer: {
    command: `bun ./node_modules/vite/bin/vite.js --port ${port} --strictPort`,
    url: `http://localhost:${port}/wpiplannerV2/`,
    reuseExistingServer: !process.env.E2E_PORT,
    timeout: 120_000,
  },
});
