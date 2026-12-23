import { test } from "node:test";
import assert from "node:assert/strict";
import { applyLatest, swapCard, type Card } from "../src/lib/log-card";
import type { HistoryPoint } from "../src/lib/progress";

const presc = { sets: 3, reps: "6-8", tempo: "3-1-1", cue: "chest to bar" };
const card: Card = {
  key: "c0", block: "B", label: "B1", exercise: "Chin-ups", presc,
  planned: { exercise: "Chin-ups", presc, load_type: "added", load_value: "10", metric_type: "reps" },
  sets: "4", reps: "5", load_type: "added", load_value: "12.5", metric_type: "reps",
  skipped: false, note: "elbow twinge",
};
const added = { default_load_type: "added", primary_metric: "reps" } as const;
const hold = { default_load_type: "bodyweight", primary_metric: "seconds" } as const;
const last: HistoryPoint = {
  date: "2026-12-01", metric_value: 9, metric_type: "reps",
  load_type: "assisted", load_value: -15, sets: 3, notes: null,
};

test("a swap drops the old lift's cue, tempo, load and note but keeps sets and reps", () => {
  const c = swapCard(card, "Ring dip", added);
  assert.deepEqual(c.presc, { sets: 3, reps: "6-8", tempo: null, cue: null });
  assert.equal(c.note, "");
  assert.equal(c.load_value, "");
  assert.equal(c.sets, "3");
  assert.equal(c.reps, "8");
});

test("swapping back restores the prescription", () => {
  const c = swapCard(swapCard(card, "Ring dip", added), "Chin-ups", added);
  assert.deepEqual(c.presc, presc);
  assert.equal(c.load_value, "10");
  assert.deepEqual(applyLatest(c, c, last), c);
});

test("a rep target is dropped for a lift measured differently, then recovered", () => {
  const c = swapCard(card, "L-sit", hold);
  assert.equal(c.reps, "");
  assert.equal(c.presc?.reps, null);
  assert.equal(swapCard(c, "Ring dip", added).reps, "8");
});

test("the latest actuals fill the load, entered positive", () => {
  const s = swapCard(card, "Ring dip", added);
  const c = applyLatest(s, s, last);
  assert.equal(c.load_type, "assisted");
  assert.equal(c.load_value, "15");
  assert.equal(c.reps, "8");
});

test("an unprescribed card takes sets and reps from the latest actuals", () => {
  const s = swapCard({ ...card, presc: null, planned: undefined }, "Ring dip", added);
  const c = applyLatest(s, s, last);
  assert.equal(c.sets, "3");
  assert.equal(c.reps, "9");
});

test("late actuals never overwrite an edit or a newer swap", () => {
  const s = swapCard(card, "Ring dip", added);
  assert.equal(applyLatest({ ...s, load_value: "20" }, s, last).load_value, "20");
  const newer = swapCard(s, "Pull-ups", added);
  assert.deepEqual(applyLatest(newer, s, last), newer);
});
