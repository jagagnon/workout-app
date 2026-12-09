import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseLogPlan } from "../src/lib/plans";

const upper = { region: "U" as const, created_at: "2026-12-09T15:00:00.000Z", body: "upper" };
const lower = { region: "L" as const, created_at: "2026-12-09T12:00:00.000Z", body: "lower" };

test("an explicit region wins, whichever plan was written last", () => {
  const choice = chooseLogPlan([upper, lower], "L", []);
  assert.equal(choice.region, "L");
  assert.equal(choice.plan?.body, "lower");
});

test("a single plan is that region", () => {
  assert.equal(chooseLogPlan([lower], undefined, []).region, "L");
  assert.equal(chooseLogPlan([upper], undefined, []).plan?.body, "upper");
});

test("both plans and nothing logged: the most recently written, not L-before-U", () => {
  // U was saved after L. order by region limit 1 would have kept Lower.
  assert.equal(chooseLogPlan([lower, upper], undefined, []).region, "U");
});

test("both unlogged and Lower written later: Lower", () => {
  const u = { region: "U", created_at: "2026-12-09T10:00:00.000Z" };
  const l = { region: "L", created_at: "2026-12-09T18:00:00.000Z" };
  assert.equal(chooseLogPlan([u, l], undefined, []).region, "L");
});

test("both plans, one already logged: open the other", () => {
  assert.equal(chooseLogPlan([upper, lower], undefined, ["U"]).region, "L");
  assert.equal(chooseLogPlan([upper, lower], undefined, ["L"]).region, "U");
});

test("both already logged: still the most recently written", () => {
  assert.equal(chooseLogPlan([lower, upper], undefined, ["U", "L"]).region, "U");
});

test("an explicit region with no plan stays on that region", () => {
  const choice = chooseLogPlan([lower], "U", []);
  assert.equal(choice.region, "U");
  assert.equal(choice.plan, null);
});

test("no plans defaults the form to Upper", () => {
  const choice = chooseLogPlan([], undefined, []);
  assert.equal(choice.region, "U");
  assert.equal(choice.plan, null);
});

test("equal timestamps fall back to alphabetical region, L before U", () => {
  const a = { region: "U", created_at: "2026-12-09T12:00:00.000Z" };
  const b = { region: "L", created_at: "2026-12-09T12:00:00.000Z" };
  assert.equal(chooseLogPlan([a, b], undefined, []).region, "L");
});
