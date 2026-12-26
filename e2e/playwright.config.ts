import { defineConfig, devices } from "@playwright/test";

const CI = !!process.env.CI;

export default defineConfig({
  testDir: "./tests",
  globalSetup: "./global-setup.ts",
  // Simulations are real, and each one takes some seconds
  timeout: 120_000,
  expect: { timeout: 15_000 },
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: 2,
  reporter: CI
    ? [["list"], ["github"], ["html", { open: "never" }]]
    : [["list"]],
  use: {
    baseURL: process.env.WEB_URL ?? "http://localhost:5173",
    locale: "en-US",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  projects: [
    {
      name: "computer",
      testIgnore: "who-gets-in.spec.ts",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "phone",
      use: devices["Pixel 7"],
      // The rest doesn't depend on the size, and accounts are limited by the hour
      testMatch: "simulation.spec.ts",
    },
    {
      // Closes the app to new accounts, which every other test creates
      name: "alone",
      dependencies: ["computer", "phone"],
      use: devices["Desktop Chrome"],
      testMatch: "who-gets-in.spec.ts",
    },
  ],
});
