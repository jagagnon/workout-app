import { test } from "node:test";
import assert from "node:assert/strict";
import { bestBodyweight, doneUnassisted } from "../src/lib/unassisted";

const p = (load_type: string, metric_value: number, date = "2026-12-20") => ({ load_type, metric_value, date });
const since = new Date("2026-10-01");

test("bodyweight and weighted sets are unassisted; assisted and zero-rep ones are not", () => {
  assert.equal(doneUnassisted([p("assisted", 5), p("bodyweight", 1)]), true);
  assert.equal(doneUnassisted([p("added", 1)]), true);
  assert.equal(doneUnassisted([p("assisted", 5), p("bodyweight", 0)]), false);
});

test("best bodyweight set ignores assisted, zero-rep and older sets", () => {
  assert.equal(bestBodyweight([p("assisted", 9), p("bodyweight", 1), p("bodyweight", 2), p("bodyweight", 6, "2026-06-01")], since), 2);
  assert.equal(bestBodyweight([p("bodyweight", 0)], since), null);
});
