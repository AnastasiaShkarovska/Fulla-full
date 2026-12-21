import { defineConfig, devices } from "@playwright/test";

// Mobile audit (frontend/e2e): every page of the site on eight phone screens, checking for
// horizontal overflow. Runs against the dev servers (Vite 5173 → Spring 8080, profile dev);
// started by `npm run dev` from the root if they are not running yet.
export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results/playwright",
  timeout: 120_000,
  fullyParallel: true,
  workers: 4,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:5173",
    ...devices["Desktop Chrome"],
    locale: "uk-UA",
    colorScheme: "light",
    // No animations: the screenshots show the final layout.
    reducedMotion: "reduce",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    // With the filter panel check (e2e/filters-collapsed.spec.ts): phone and laptop.
    {
      name: "mobile",
      testMatch: /(mobile-overflow|filters-collapsed)\.spec\.ts/,
      dependencies: ["setup"],
    },
    // Desktop regression check (e2e/desktop-unchanged.spec.ts): only on demand.
    ...(process.env.DESKTOP_COMPARE
      ? [
          {
            name: "desktop",
            testMatch: /desktop-unchanged\.spec\.ts/,
            dependencies: ["setup"],
          },
        ]
      : []),
  ],
  snapshotPathTemplate: "test-results/desktop-baseline/{arg}{ext}",
  webServer: {
    command: "npm run dev",
    cwd: "..",
    url: "http://localhost:5173/api/session",
    reuseExistingServer: true,
    timeout: 300_000,
  },
});
