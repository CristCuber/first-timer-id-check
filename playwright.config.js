// The tests of the pages: `npm run test:pages`. Each worker runs its own app
// (test/pages/app.js), so they do not see each other's data.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "test/pages",
  fullyParallel: true,
  workers: 4,
  timeout: 30_000,
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: { locale: "th-TH", timezoneId: "Asia/Bangkok", colorScheme: "light", trace: "retain-on-failure" },
  projects: [
    { name: "android", use: devices["Pixel 7"] },
    { name: "iphone", use: devices["iPhone 15"] },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
});
