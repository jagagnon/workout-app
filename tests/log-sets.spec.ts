import { test, expect } from "@playwright/test";
import { sessionToken } from "../src/lib/auth";

const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
const TODAY = day(0);

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: "wa_session", value: sessionToken()!, url: "http://localhost:3000" }]);
});

test("each set is logged by tapping, and history shows what was done", async ({ page }) => {
  await page.request.post("/api/plan", { data: {
    date: TODAY, region: "U", stimulus: "Strength", body: "B1: Pull-ups 3x6 | B2: Dips 3x8",
    items: [
      { block: "B", label: "B1", exercise: "Pull-ups", sets: 3, reps: "6", load_type: "added", load_value: 7.5 },
      { block: "B", label: "B2", exercise: "Dips", sets: 3, reps: "6-8", load_type: "bodyweight" },
    ],
  } });
  await page.goto(`/log?date=${TODAY}&region=U`);

  const pullups = page.locator(".log-card").first();
  const set = (n: number) => pullups.getByRole("button", { name: new RegExp(`^Set ${n}:`) });
  await set(1).click({ clickCount: 2, delay: 20 });
  await set(2).click({ clickCount: 2, delay: 20 });
  await set(3).click({ clickCount: 3, delay: 20 });
  await expect(set(1)).toHaveAccessibleName("Set 1: 5");
  await expect(set(3)).toHaveAccessibleName("Set 3: 4");
  // One more set than the tap cycle allows for: above target.
  await pullups.getByRole("button", { name: "one more" }).click();
  await expect(set(3)).toHaveAccessibleName("Set 3: 5");
  await pullups.getByRole("button", { name: "one less" }).click();

  // Marked sets survive a reload mid-workout.
  await page.reload();
  await expect(set(3)).toHaveAccessibleName("Set 3: 4");

  // Dips were never touched, so submitting has to ask rather than guess.
  await page.getByRole("button", { name: "Log session" }).click();
  await expect(page.getByText("No sets marked on Dips.")).toBeVisible();
  await page.getByRole("button", { name: "Skip it & log" }).click();
  await expect(page.getByText("Pull-ups 5, 5, 4 @ +7.5kg")).toBeVisible();
  await expect(page.getByText("Dips — skipped")).toBeVisible();

  await page.goto(`/log?date=${TODAY}&region=U`);
  const row = page.locator(".log-card").first().locator(".log-hist-row").first();
  await expect(row.locator(".set-result")).toHaveText("554/ 6");
  await expect(row.locator(".short")).toHaveCount(3);
  await expect(page.getByText("* sets not recorded")).not.toHaveCount(0);

  await page.goto("/sessions");
  await page.locator(".session-row summary").first().click();
  await expect(page.locator(".session-row").first().locator(".set-result").first()).toHaveText("554/ 6");
});
