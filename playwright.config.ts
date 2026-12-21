import { defineConfig, devices } from '@playwright/test';

// Every run builds the app and serves that build on a port of its own, never
// the dev server's 3000: a server that was already there could be another
// checkout or an older build, and testing it would go unnoticed. A port
// already in use stops the run instead. E2E_PORT picks another port, for
// running two sets of tests side by side: each port has its own build and
// results folder, since a run empties both when it starts.
const port = Number(process.env.E2E_PORT ?? 3100);

// Firefox only: it is the one Playwright browser cached locally, so this
// avoids a Chromium download.
export default defineConfig({
  testDir: './tests/e2e',
  outputDir: `test-results/${port}`,
  // Underscore-prefixed specs are gitignored local scratch files.
  testIgnore: '**/_*.spec.ts',
  // A test that needs longer sets its own (the tutorial walks do). Short
  // limits make a hung step fail within seconds: a single click that never
  // lands would otherwise sit out the whole test timeout.
  timeout: 45_000,
  // Single tests are spread over the workers, not whole files: one long file
  // would otherwise set the wall time on its own.
  fullyParallel: true,
  // Half the cores, and two on CI's small runners: enough for every Firefox,
  // the preview server and the timed tutorial steps to keep pace.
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
    // The development build keeps Svelte's runtime warnings, which the console
    // guard in fixtures.ts relies on, and adds the design-system gallery
    // (vite.config.ts). NODE_ENV has to be set as well as the mode for Svelte
    // to compile in development mode.
    command:
      'NODE_ENV=development bun ./node_modules/vite/bin/vite.js build --mode development --logLevel error && ' +
      `NODE_ENV=development bun ./node_modules/vite/bin/vite.js preview --mode development --port ${port} --strictPort`,
    url: `http://localhost:${port}/wpiplannerV2/`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
