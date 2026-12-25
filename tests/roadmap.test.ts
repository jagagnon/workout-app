import { test } from "node:test";
import assert from "node:assert/strict";
import { METRICS, metricStatus, roadmapStatus } from "../src/lib/roadmap";

const band = METRICS.find((m) => m.key === "band")!;
const pullup = METRICS.find((m) => m.key === "pullup")!;
const best = (value: number) => ({ value, date: "2026-08-20" });

test("less assist is better: 20kg of help clears nothing, 10kg clears three steps", () => {
  assert.deepEqual(metricStatus(band, best(-20)).cleared, [false, false, false, false]);
  const s = metricStatus(band, best(-10));
  assert.deepEqual(s.cleared, [true, true, true, false]);
  assert.equal(band.format(s.next!), "no assist");
});

test("the next step is the first one not reached", () => {
  assert.equal(metricStatus(pullup, best(8.5)).next, 9);
  assert.equal(metricStatus(pullup, best(9)).next, 12);
  assert.equal(metricStatus(pullup, best(12.5)).next, 15);
});

test("clearing every step leaves no next one", () => {
  assert.equal(metricStatus(pullup, best(20)).next, null);
  assert.equal(metricStatus(band, best(0)).next, null);
});

test("a lift that was never logged starts at the first step", () => {
  const s = metricStatus(pullup, null);
  assert.deepEqual(s.cleared, [false, false, false, false]);
  assert.equal(s.next, 9);
});

test("both lifts climb through the same number of steps", () => {
  assert.equal(new Set(METRICS.map((m) => m.targets.length)).size, 1);
  for (const m of METRICS) assert.deepEqual(m.targets, [...m.targets].sort((a, b) => a - b));
});

test("roadmapStatus covers every metric in order", () => {
  assert.deepEqual(roadmapStatus({ band: null, pullup: null }).map((r) => r.metric.key), ["band", "pullup"]);
});
