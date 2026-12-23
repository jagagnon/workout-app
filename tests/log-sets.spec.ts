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
  const slots = pullups.locator(".set-slot");
  const values = () => slots.evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  const key = (n: number) => pullups.locator(".set-keys").getByRole("button", { name: String(n), exact: true });

  // Three sets, three touches.
  await key(6).click();
  await key(5).click();
  await key(4).click();
  expect(await values()).toEqual(["6", "5", "4"]);

  await pullups.getByRole("button", { name: "undo" }).click();
  await pullups.getByRole("button", { name: "all 6" }).click();
  expect(await values()).toEqual(["6", "5", "6"]);
  // A number the keys don't offer is typed into the set itself.
  await slots.nth(2).fill("12");
  await slots.nth(2).fill("4");

  // Marked sets survive a reload mid-workout.
  await page.reload();
  await expect(slots.nth(2)).toHaveValue("4");

  // Dips were never touched, so submitting has to ask rather than guess.
  await page.getByRole("button", { name: "Log session" }).click();
  await expect(page.getByText("No sets marked on Dips.")).toBeVisible();
  await page.getByRole("button", { name: "Skip it & log" }).click();
  await expect(page.getByText("Pull-ups 6, 5, 4 @ +7.5kg")).toBeVisible();
  await expect(page.getByText("Dips — skipped")).toBeVisible();

  await page.goto(`/log?date=${TODAY}&region=U`);
  const row = page.locator(".log-card").first().locator(".log-hist-row").first();
  await expect(row.locator(".set-result")).toHaveText("654/ 6");
  await expect(row.locator(".short")).toHaveCount(2);
  await expect(page.getByText("* sets not recorded")).not.toHaveCount(0);

  await page.goto("/sessions");
  await page.locator(".session-row summary").first().click();
  await expect(page.locator(".session-row").first().locator(".set-result").first()).toHaveText("654/ 6");
});
