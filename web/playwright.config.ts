// Playwright config for the browser smoke and accessibility tests in tests/e2e. Against a local production build by
// default (`next start` on port 3100, calls from web/data/*.json), or against BASE_URL, e.g. the live site.
import { defineConfig, devices } from "@playwright/test";

const base = process.env.BASE_URL ?? "http://localhost:3100";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: base, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.BASE_URL ? undefined : {
    command: "npm run start -- -p 3100", url: base, reuseExistingServer: !process.env.CI, timeout: 120_000,
  },
});
