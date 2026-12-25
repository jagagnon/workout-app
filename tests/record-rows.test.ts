import { test } from "node:test";
import assert from "node:assert/strict";
import { bestSet, fmtLoad, fmtMetric, trendsByLoad, trendValue, type HistoryPoint } from "../src/lib/record-rows";

const p = (load_type: string, load_value: number | null, metric_value = 5, metric_type = "reps"): HistoryPoint =>
  ({ date: "2026-12-01", load_type, load_value, metric_value, metric_type });

test("an assisted lift trends by load, with assist negative and bodyweight at zero", () => {
  const h = [p("assisted", -25), p("assisted", -10), p("bodyweight", null)];
  assert.equal(trendsByLoad(h), true);
  assert.deepEqual(h.map((x) => trendValue(x, true)), [-25, -10, 0]);
  assert.deepEqual(h.map(fmtLoad), ["-25", "-10", "BW"]);
});

test("added weight sets the trend once it dominates, and a tie goes to the latest", () => {
  assert.equal(trendsByLoad([p("bodyweight", null), p("added", 5), p("added", 7.5)]), true);
  assert.equal(trendsByLoad([p("bodyweight", null), p("added", 5)]), true);
  assert.equal(trendsByLoad([p("added", 5), p("bodyweight", null)]), false);
});

test("plain bodyweight work trends by its reps, seconds or metres", () => {
  const hold = p("bodyweight", null, 30, "seconds");
  assert.equal(trendsByLoad([hold]), false);
  assert.equal(trendValue(hold, false), 30);
  assert.equal(fmtMetric(hold), "30s");
  assert.equal(fmtMetric(p("bodyweight", null, 40, "meters")), "40m");
});

test("added weight is signed and a dumbbell is not", () => {
  assert.equal(fmtLoad(p("added", 7.5)), "+7.5");
  assert.equal(fmtLoad(p("external", 20)), "20");
});

test("the best set is the heaviest load, then the most reps at it", () => {
  const h = [p("added", 18.75, 3), p("added", 18.75, 4), p("added", 7.5, 8)];
  assert.equal(bestSet(h), h[1]);
  const assisted = [p("assisted", -25, 5), p("assisted", -5, 3), p("assisted", -10, 4), p("bodyweight", null, 0)];
  assert.equal(bestSet(assisted), assisted[1]);
  assert.equal(bestSet([...assisted, p("bodyweight", null, 1)]).load_type, "bodyweight");
  const reps = [p("bodyweight", null, 12), p("bodyweight", null, 16), p("bodyweight", null, 9)];
  assert.equal(bestSet(reps), reps[1]);
});
