import { test } from "node:test";
import assert from "node:assert/strict";
import { bestSet, hasProgressed, fmtLoad, fmtMetric, trendsByLoad, trendValue, type HistoryPoint } from "../src/lib/record-rows";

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

test("added weight and a dumbbell read the same, with no plus", () => {
  assert.equal(fmtLoad(p("added", 7.5)), "7.5");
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

test("recent weight on a mostly bodyweight lift makes load the trend", () => {
  const bw = Array.from({ length: 6 }, () => p("bodyweight", null, 8));
  assert.equal(trendsByLoad([...bw, p("added", 5), p("added", 7.5)]), true);
  assert.equal(trendsByLoad([...bw, p("added", 5)]), false);
});

test("a lift earns its row through load, assist or time, not reps", () => {
  const heavier = [p("external", 20, 8), p("external", 20, 8), p("external", 22.5, 8)];
  assert.equal(hasProgressed(heavier), true);
  assert.equal(hasProgressed([...heavier, p("external", 20, 8)]), true, "a lighter day does not lose the row");
  assert.equal(hasProgressed(heavier.slice(1)), true, "two sessions are enough");
  assert.equal(hasProgressed(heavier.slice(2)), false, "one session has nothing to rise from");
  assert.equal(hasProgressed([26, 16, 20, 24].map((kg) => p("external", kg))), true, "a heavy first session does not hide it");
  assert.equal(hasProgressed([p("bodyweight", null), p("bodyweight", null), p("external", 12)]), true, "weight added to a bodyweight lift");
  assert.equal(hasProgressed([p("assisted", -20), p("assisted", -15), p("assisted", -10)]), true);
  assert.equal(hasProgressed([p("external", 20), p("external", 20), p("external", 17.5)]), false);
  assert.equal(hasProgressed([8, 10, 12].map((n) => p("bodyweight", null, n))), false);
  assert.equal(hasProgressed([20, 25, 30].map((n) => p("bodyweight", null, n, "seconds"))), true);
  assert.equal(hasProgressed([30, 30, 30].map((n) => p("bodyweight", null, n, "seconds"))), false);
});
