import { test, expect } from "@playwright/test";
import { sessionToken } from "../src/lib/auth";

// 21:30 in Boston on Tue 8 Dec 2026 — already 9 Dec in Zurich and in UTC.
const BOSTON_EVENING = new Date("2026-12-09T02:30:00.000Z");

test.describe("log date follows the browser calendar", () => {
  test.describe.configure({ timeout: 90_000 });

  test.beforeEach(async ({ context }) => {
    const token = sessionToken();
    if (!token) throw new Error("SESSION_SECRET must be set for the dev server and this test");
    await context.addCookies([{ name: "wa_session", value: token, url: "http://localhost:3000" }]);
  });

  test.describe("America/New_York", () => {
    test.use({ timezoneId: "America/New_York" });

    test("21:30 local on 8 Dec asks for the 8 Dec plan", async ({ page }) => {
      await page.clock.install({ time: BOSTON_EVENING });
      await page.goto("/log");
      await expect(page).toHaveURL(/[?&]date=2026-12-08(?:&|$)/);
    });

    test("an explicit date is kept", async ({ page }) => {
      await page.clock.install({ time: BOSTON_EVENING });
      await page.goto("/log?date=2026-12-01&region=U");
      await expect(page).toHaveURL(/date=2026-12-01/);
      await expect(page).toHaveURL(/region=U/);
      await expect(page).not.toHaveURL(/date=2026-12-08/);
    });
  });

  test.describe("Europe/Zurich", () => {
    test.use({ timezoneId: "Europe/Zurich" });

    test("the same instant asks for the 9 Dec plan", async ({ page }) => {
      await page.clock.install({ time: BOSTON_EVENING });
      await page.goto("/log");
      await expect(page).toHaveURL(/[?&]date=2026-12-09(?:&|$)/);
    });
  });
});
