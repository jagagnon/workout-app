import postgres from "postgres";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1"];

// The browser tests wipe and refill their database, so they never fall back to
// DATABASE_URL: .env.local points that at the live training log. The check reads
// the options postgres.js will actually connect with, not our own parse of the URL.
export function e2eDatabaseUrl(): string {
  const url = process.env.E2E_DATABASE_URL;
  if (!url) {
    throw new Error("E2E_DATABASE_URL is not set. Point it at a throwaway local database; see README, Browser tests.");
  }
  const { host, database } = postgres(url).options;
  if (!host.every((h) => LOCAL_HOSTS.includes(h)) || !database.endsWith("_test")) {
    throw new Error("E2E_DATABASE_URL must be a database on localhost whose name ends in _test: the browser tests erase it.");
  }
  return url;
}
