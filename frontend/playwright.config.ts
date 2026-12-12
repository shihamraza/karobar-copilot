import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run against the app in mock mode: no backend, no network (CLAUDE.md rule 2).
// Run: npm run test:e2e   (first time: npx playwright install chromium)
const executablePath = process.env.PW_CHROMIUM || undefined;

export default defineConfig({
  testDir: "e2e",
  timeout: 45_000,
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:5174",
    trace: "retain-on-failure",
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    { name: "desktop", testIgnore: /(mobile|cctv)\.spec/, use: { ...devices["Desktop Chrome"], launchOptions: executablePath ? { executablePath } : {} } },
    // Live camera (CCTV module): Chromium's fake camera, auto-accepted; detection is the scripted ?detector=fake.
    { name: "camera", testMatch: /cctv\.spec/, use: { ...devices["Desktop Chrome"], permissions: ["camera"], launchOptions: { ...(executablePath ? { executablePath } : {}), args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] } } },
    { name: "phone", testMatch: /mobile\.spec/, use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, launchOptions: executablePath ? { executablePath } : {} } },
  ],
  webServer: {
    command: "npx vite --port 5174 --strictPort",
    url: "http://localhost:5174",
    reuseExistingServer: false,
    env: { VITE_DATA_SOURCE: "mock" },
    timeout: 60_000,
  },
});
