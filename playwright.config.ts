import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 45000,
  use: {
    baseURL: "http://127.0.0.1:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions:
      process.platform === "win32"
        ? {
            executablePath:
              "C:/Program Files/Google/Chrome/Application/chrome.exe",
          }
        : {},
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
    // No AI calls from browser tests: deterministic and free.
    env: {
      APP_MODE: "demo",
      DATA_FILE: "test-results/e2e-records.json",
      EXTRACTION_PROVIDER: "none",
      SPEECH_PROVIDER: "none",
      OPENAI_API_KEY: "",
      // The suite makes more requests per minute than one visitor would.
      RATE_LIMIT_PER_MINUTE: "2000",
    },
  },
});
