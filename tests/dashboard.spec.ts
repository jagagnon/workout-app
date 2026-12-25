import { test, expect } from "@playwright/test";
import { sessionToken } from "../src/lib/auth";

// Without the cookie every page here redirects to /login. The sessions these tests
// read are made up in tests/e2e/global-setup.ts.
test.beforeEach(async ({ context }) => {
  const token = sessionToken();
  if (!token) throw new Error("SESSION_SECRET must be set for the dev server and this test");
  await context.addCookies([{ name: "wa_session", value: token, url: "http://localhost:3000" }]);
});

// The card titles are divs, not headings — asserting on headings that never existed
// meant this spec had been failing silently rather than guarding anything.
test("dashboard renders the ladder and its cards", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /muscle.?up project/i })).toBeVisible();
  await expect(page.getByText("25 kg").first()).toBeVisible();
  await expect(page.locator(".step")).toHaveCount(2);
  await expect(page.getByText("Last 3 weeks")).toBeVisible();
});

test("current assist is dated so a stale reading is visible", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".stat-meta")).toContainText("As of");
});

test("all PRs is reachable and rows carry a unit caption", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Records" }).click();
  await expect(page.getByRole("heading", { name: "Records" })).toBeVisible();
  await expect(page.locator(".pr-section-caption").first()).toBeVisible();
  // Sections start collapsed; the rows only show once one is opened.
  await page.locator(".pr-section-head").first().click();
  await expect(page.locator(".pr-row").first()).toBeVisible();
});

test("an exercise page opens from the PR board", async ({ page }) => {
  await page.goto("/prs");
  await page.locator(".pr-section-head").first().click();
  await page.locator(".pr-name").first().click();
  await expect(page.getByText("Progression")).toBeVisible();
});

test("going back from an exercise returns to the same spot on Records", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 360 });
  await page.goto("/prs");
  await page.locator(".pr-section-head").first().click();
  const lift = page.locator(".pr-name").first();
  await lift.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const y = await page.evaluate(() => window.scrollY);
  expect(y).toBeGreaterThan(0);
  await lift.click();
  await expect(page.getByText("Progression")).toBeVisible();
  await page.goBack();
  await expect(lift).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(y);
});

test("today's card starts the planned session, and the menu stays on the log page", async ({ page }) => {
  await page.goto("/");
  const today = await page.evaluate(() => new Date().toLocaleDateString("en-CA"));
  await page.request.post("/api/plan", { data: { date: today, region: "L", stimulus: "Volume", body: "B1: Dips 3x8" } });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Today: Lower, Volume" })).toBeVisible();
  await page.getByRole("link", { name: "Start session" }).click();
  await expect(page.locator(".page-head")).toContainText("Lower, Volume");
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
});

test("the title and first card stay put between tabs", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const spots: number[][] = [];
  for (const tab of ["Home", "Log a session", "Records", "Sessions"]) {
    await page.getByRole("link", { name: tab, exact: true }).click();
    await expect(page.getByRole("link", { name: tab, exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(tab === "Home" ? "Muscle-up project" : tab.split(" ")[0]);
    spots.push(await page.evaluate(() => {
      const head = document.querySelector(".page-head")!;
      return [head.querySelector("h1")!.getBoundingClientRect().top, head.getBoundingClientRect().bottom];
    }));
  }
  for (const s of spots) expect(s).toEqual(spots[0]);
});

test("no page is wider than a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/", "/prs", "/sessions", "/exercise/Pull-ups"]) {
    await page.goto(path);
    await expect(page.locator(".card").first()).toBeVisible();
    await expect(page.locator(".today-card a, .pr, .session-row, .recharts-wrapper").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(390);
  }
});

test("a bodyweight muscle-up shows as no assist and finishes the roadmap", async ({ page }) => {
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const res = await page.request.post("/api/log", { data: {
    date: yesterday, region: "U", entries: [{ exercise: "Muscle-up", metric: 1, load_type: "bodyweight" }],
  } });
  expect(res.ok()).toBe(true);
  await page.goto("/");
  await expect(page.locator(".stats strong").first()).toHaveText("No assist");
  await expect(page.locator(".step").first()).toContainText("all done");

  await page.goto("/prs");
  const key = page.locator(".pr tr", { hasText: "Muscle-up" });
  await expect(key.locator(".add")).toHaveText("BW");
  await expect(key.locator("td").last()).toHaveText("1 @ BW");
  await page.locator(".pr-section-head", { hasText: "Bodyweight" }).click();
  await expect(page.locator(".pr-row", { hasText: "Muscle-up" }).locator(".pr-latest")).toContainText("@ BW");
});
