import { defineConfig } from "@playwright/test";

// /log is behind the session cookie. Mint it from SESSION_SECRET, and give the
// dev server the same value when the environment has none.
process.env.SESSION_SECRET ||= "playwright-session-secret";

export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  use: { baseURL: "http://localhost:3000" },
  webServer: { command: "npm run dev", url: "http://localhost:3000", reuseExistingServer: true },
});
