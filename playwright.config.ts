import { defineConfig, devices } from '@playwright/test';

// A run given its own port starts its own server: reusing whatever answers on
// a shared port could silently test another checkout.
const port = Number(process.env.E2E_PORT ?? 3000);

// Firefox only: it is the one Playwright browser cached locally, so this
// avoids a Chromium download.
//
// Tests tagged @quick take one path through each core area. Unless E2E_FULL
// is set (`test:e2e:full`) they are all a run gets, so the slow full run is
// only ever asked for. That holds for a named spec file or a -g pattern too:
// `bun run test:e2e:full <file>` runs all of one file.
const full = !!process.env.E2E_FULL;

export default defineConfig({
  testDir: './tests/e2e',
  // Underscore-prefixed specs are gitignored local scratch files.
  testIgnore: '**/_*.spec.ts',
  grep: full ? undefined : /@quick/,
  // A test that needs longer sets its own (the tutorial walks do). Short
  // limits make a hung step fail within seconds: a single click that never
  // lands would otherwise sit out the whole test timeout.
  timeout: 45_000,
  // Single tests are spread over the workers, not whole files: one long file
  // would otherwise set the wall time on its own.
  fullyParallel: true,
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
    actionTimeout: 10_000,
  },
  projects: [{ name: 'firefox', use: { ...devices['Desktop Firefox'] } }],
  webServer: {
    command: `bun ./node_modules/vite/bin/vite.js --port ${port} --strictPort`,
    url: `http://localhost:${port}/wpiplannerV2/`,
    reuseExistingServer: !process.env.E2E_PORT,
    timeout: 120_000,
  },
});
