import { test } from "node:test";
import assert from "node:assert/strict";
import { setCells, setKeys, topOfRange } from "../src/lib/set-reps";

test("keys sit around the target and never go below one step", () => {
  assert.deepEqual(setKeys(6, "reps"), [2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(setKeys(3, "reps"), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(setKeys(30, "seconds"), [10, 15, 20, 25, 30, 35, 40]);
});

test("the target is the top of the range", () => {
  assert.equal(topOfRange("6-8"), 8);
  assert.equal(topOfRange(null), null);
});

test("cells flag sets under the target and prescribed sets not done", () => {
  assert.deepEqual(setCells([6, 5], 3, "6"), [
    { text: "6", short: false }, { text: "5", short: true }, { text: "–", short: true },
  ]);
  assert.deepEqual(setCells([5, 5, 5, 5], 3, null).map((c) => c.short), [false, false, false, false]);
});
