import { defineConfig } from "@playwright/test";

// Runs against the production images in deploy/compose.test.yaml, on an empty database.
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    baseURL: "http://localhost:3011",
    channel: process.env.E2E_CHANNEL,
    trace: "retain-on-failure",
  },
});
