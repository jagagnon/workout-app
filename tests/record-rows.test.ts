import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketFor, fmtLoad, fmtMetric, trendsByLoad, trendValue, type HistoryPoint } from "../src/lib/record-rows";

const p = (load_type: string, load_value: number | null, metric_value = 5, metric_type = "reps"): HistoryPoint =>
  ({ date: "2026-12-01", load_type, load_value, metric_value, metric_type });

test("an assisted lift is bodyweight work that trends by load", () => {
  const h = [p("assisted", -25), p("assisted", -10), p("bodyweight", null)];
  assert.equal(bucketFor(h), "reps");
  assert.equal(trendsByLoad(h, "reps"), true);
  assert.deepEqual(h.map((x) => trendValue(x, true)), [-25, -10, 0]);
  assert.deepEqual(h.map(fmtLoad), ["-25", "-10", "BW"]);
});

test("a lift that is mostly weighted is loaded, even if it began with assist", () => {
  assert.equal(bucketFor([p("assisted", -10), p("added", 5), p("added", 7.5)]), "added");
  assert.equal(bucketFor([p("bodyweight", null), p("added", 5)]), "added");
  assert.equal(bucketFor([p("added", 5), p("bodyweight", null)]), "reps");
});

test("plain bodyweight work trends by its reps, seconds or metres", () => {
  const hold = [p("bodyweight", null, 30, "seconds")];
  assert.equal(bucketFor(hold), "hold");
  assert.equal(trendsByLoad(hold, "hold"), false);
  assert.equal(trendValue(hold[0], false), 30);
  assert.equal(fmtMetric(hold[0]), "30s");
  assert.equal(bucketFor([p("bodyweight", null, 40, "meters")]), "distance");
});

test("added weight is signed and a dumbbell is not", () => {
  assert.equal(fmtLoad(p("added", 7.5)), "+7.5");
  assert.equal(fmtLoad(p("external", 20)), "20");
});
