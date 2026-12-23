import { test } from "node:test";
import assert from "node:assert/strict";
import { setCells, tapSet, topOfRange } from "../src/lib/set-reps";

test("tapping records the target, then one less each time, then clears", () => {
  const seen: Array<number | null> = [];
  let v: number | null = null;
  for (let i = 0; i < 4; i++) { v = tapSet(v, 3, "reps"); seen.push(v); }
  assert.deepEqual(seen, [3, 2, 1, null]);
  assert.equal(tapSet(30, 30, "seconds"), 25);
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
