import { defineConfig } from "@playwright/test";
import { e2eDatabaseUrl } from "./tests/e2e/database";

// Every page is behind the session cookie. Mint it from SESSION_SECRET, and give
// the dev server the same value when the environment has none.
process.env.SESSION_SECRET ||= "playwright-session-secret";

export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  globalSetup: "./tests/e2e/global-setup.ts",
  use: { baseURL: "http://localhost:3000" },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    // Overrides .env.local, which points at the live database. A server that is
    // already running may be using that one, so never reuse it.
    env: { DATABASE_URL: e2eDatabaseUrl() },
    reuseExistingServer: false,
  },
});
