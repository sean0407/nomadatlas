import { defineConfig, devices } from "@playwright/test";

// Runs against the real Worker (wrangler dev) and a rebuilt test database with fictional places.
// Before this: npx tsx tests/e2e/seed.ts, then build with PLACES_FILE and SPACES_FILE (see .github/workflows/ci.yml).
const BASE = "http://localhost:8787";
const channel = process.env.PW_CHANNEL;
const launchOptions = { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] };

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 4,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: BASE, locale: "en-US", timezoneId: "Europe/London", trace: "retain-on-failure", extraHTTPHeaders: { "x-test-visitor": "shared" }, launchOptions },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"], channel } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel, viewport: { width: 1280, height: 800 } } },
  ],
  webServer: { command: "npx wrangler dev --port 8787 --var TEST_MODE:1 --show-interactive-dev-session=false", url: `${BASE}/api/health`, timeout: 60_000, stdout: "pipe" },
});
