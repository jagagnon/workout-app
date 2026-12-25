import { test } from "node:test";
import assert from "node:assert/strict";
import { bestBodyweight, doneUnassisted, isUnassisted } from "../src/lib/unassisted";

const p = (load_type: string, metric_value: number, date = "2026-12-20", load_value: number | null = load_type === "assisted" ? -10 : null) =>
  ({ load_type, metric_value, date, load_value });
const since = new Date("2026-10-01");

test("bodyweight and weighted sets are unassisted; assisted and zero-rep ones are not", () => {
  assert.equal(doneUnassisted([p("assisted", 5), p("bodyweight", 1)]), true);
  assert.equal(doneUnassisted([p("added", 1)]), true);
  assert.equal(doneUnassisted([p("assisted", 5), p("bodyweight", 0)]), false);
});

test("assisted 0 counts as unassisted; negative assist does not", () => {
  assert.equal(isUnassisted({ load_type: "assisted", load_value: 0 }), true);
  assert.equal(isUnassisted({ load_type: "assisted", load_value: -5 }), false);
  assert.equal(isUnassisted({ load_type: "bodyweight", load_value: null }), true);
  assert.equal(isUnassisted({ load_type: "external", load_value: null }), true);
  assert.equal(doneUnassisted([p("assisted", 3, "2026-12-22", 0)]), true);
});

test("best bodyweight set ignores assisted, zero-rep and older sets", () => {
  assert.equal(bestBodyweight([p("assisted", 9), p("bodyweight", 1), p("bodyweight", 2), p("bodyweight", 6, "2026-06-01")], since), 2);
  assert.equal(bestBodyweight([p("bodyweight", 0)], since), null);
});
