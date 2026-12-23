import { test, expect } from "@playwright/test";
import { sessionToken } from "../src/lib/auth";

const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
const TODAY = day(0);

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: "wa_session", value: sessionToken()!, url: "http://localhost:3000" }]);
});

test("each set is logged with one tap, and history shows what was done", async ({ page }) => {
  await page.request.post("/api/plan", { data: {
    date: TODAY, region: "U", stimulus: "Strength", body: "B1: Pull-ups 3x6 | B2: Dips 3x8",
    items: [
      { block: "B", label: "B1", exercise: "Pull-ups", sets: 3, reps: "6", load_type: "added", load_value: 7.5 },
      { block: "B", label: "B2", exercise: "Dips", sets: 3, reps: "6-8", load_type: "bodyweight" },
    ],
  } });
  await page.goto(`/log?date=${TODAY}&region=U`);

  const pullups = page.locator(".log-card").first();
  const done = pullups.locator(".set-done button");
  const pick = pullups.locator(".set-pick");

  // Three sets, three touches.
  await pick.getByRole("button", { name: "Set 1: got 6" }).click();
  await pick.getByRole("button", { name: "Set 2: 5" }).click();
  await pick.getByRole("button", { name: "Set 3: 3" }).click();
  await expect(done).toHaveText(["6", "5", "3"]);
  await expect(pick).toHaveCount(0);

  // Correct one set, then type a number the buttons don't offer.
  await done.nth(2).click();
  await pick.getByRole("button", { name: "Set 3: 4" }).click();
  await done.nth(0).click();
  await pick.getByRole("button", { name: "Another number" }).click();
  await pick.getByRole("textbox").fill("9");
  await pick.getByRole("button", { name: "Save set 1" }).click();
  await expect(done).toHaveText(["9", "5", "4"]);
  await done.nth(0).click();
  await pick.getByRole("button", { name: "Set 1: got 6" }).click();

  // Marked sets survive a reload mid-workout.
  await page.reload();
  await expect(done).toHaveText(["6", "5", "4"]);

  // Dips were never touched, so submitting has to ask rather than guess.
  await page.getByRole("button", { name: "Log session" }).click();
  await expect(page.getByText("No sets marked on Dips.")).toBeVisible();
  await page.getByRole("button", { name: "Skip it & log" }).click();
  await expect(page.getByText("Pull-ups 6, 5, 4 @ +7.5kg")).toBeVisible();
  await expect(page.getByText("Dips — skipped")).toBeVisible();

  await page.goto(`/log?date=${TODAY}&region=U`);
  await page.locator(".log-last").first().click();
  const row = page.locator(".log-card").first().locator(".log-hist-row").first();
  await expect(row.locator(".set-result")).toHaveText("654");
  await expect(row.locator(".short")).toHaveCount(2);
  await expect(page.getByText("* sets not recorded")).not.toHaveCount(0);

  await page.goto("/sessions");
  await page.locator(".session-row summary").first().click();
  await expect(page.locator(".session-row").first().locator(".set-result").first()).toHaveText("654/ 6");
});

test("a block of four shows one open lift, and sections move by tab or swipe", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await context.addCookies([{ name: "wa_session", value: sessionToken()!, url: "http://localhost:3000" }]);
  const page = await context.newPage();
  const lift = (label: string, exercise: string) =>
    ({ block: label[0], label, exercise, sets: 2, reps: "8", tempo: "3-1-1-0", load_type: "bodyweight" });
  await page.request.post("/api/plan", { data: {
    date: day(1), region: "U", stimulus: "Volume", body: "B1: Pull-ups 2x8 | C1: Push-ups 2x8",
    items: [lift("B1", "Pull-ups"), lift("B2", "Dips"), lift("B3", "Chin-ups"), lift("B4", "Muscle-up"), lift("C1", "Push-ups")],
  } });
  await page.goto(`/log?date=${day(1)}&region=U`);

  const rows = page.locator(".log-row");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText("2 × 8");
  await expect(rows.first()).toContainText("3-1-1-0");

  // Finishing a lift opens the next one and leaves its result on the row.
  await page.getByRole("button", { name: "Set 1: got 8" }).click();
  await page.getByRole("button", { name: "Set 2: 7" }).click();
  await expect(rows.first()).toContainText("Pull-ups");
  await expect(rows.first()).toContainText("8 7");
  await expect(page.locator(".log-aim")).toHaveCount(1);
  await rows.filter({ hasText: "Muscle-up" }).click();
  await expect(rows.filter({ hasText: "Muscle-up" })).toHaveCount(0);
  await expect(rows.filter({ hasText: "Dips" })).toHaveCount(1);

  // Logging is on the last section only.
  await expect(page.getByRole("button", { name: "Log session" })).toHaveCount(0);
  const swipe = (from: number, to: number) => page.locator(".log-group").evaluate((el, [a, b]) => {
    const at = (x: number) => [new Touch({ identifier: 1, target: el, clientX: x, clientY: 300 })];
    el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: at(a), changedTouches: at(a) }));
    el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [], changedTouches: at(b) }));
  }, [from, to]);
  await swipe(300, 120);
  await expect(page.locator(".log-tabs [aria-current]")).toContainText("Accessory");
  await expect(page.getByRole("button", { name: "Log session" })).toBeVisible();
  await swipe(120, 300);
  await expect(page.locator(".log-tabs [aria-current]")).toContainText("Superset");
  await context.close();
});
