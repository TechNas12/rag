import { defineConfig } from "@playwright/test";

// Needs the test API, which starts on an empty database:
//   ./dev.sh --profile e2e up --force-recreate api-e2e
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
  webServer: {
    command: "next dev --port 3011",
    url: "http://localhost:3011/login",
    env: { API_URL: "http://127.0.0.1:8011", NEXT_DIST_DIR: ".next-e2e" },
    timeout: 120_000,
  },
});
