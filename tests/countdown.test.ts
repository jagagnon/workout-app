import { test } from "node:test";
import assert from "node:assert/strict";
import { countdown } from "../src/lib/countdown";

const START = new Date("2026-06-01T00:00:00Z");
const GOAL = new Date("2026-12-01T00:00:00Z");
const at = (iso: string) => countdown(START, GOAL, new Date(iso));

test("a part day still counts as a day to go", () => {
  assert.equal(at("2026-11-29T00:00:00Z").days, 2);
  assert.equal(at("2026-11-29T00:00:01Z").days, 2);
  assert.equal(at("2026-11-30T23:59:59Z").days, 1);
});

test("elapsed runs from 0 to 1 across the window", () => {
  assert.equal(at("2026-06-01T00:00:00Z").elapsed, 0);
  assert.equal(at("2026-08-31T12:00:00Z").elapsed, 0.5);
  assert.equal(at("2026-12-01T00:00:00Z").elapsed, 1);
});

test("both are clamped outside the window", () => {
  assert.equal(at("2026-05-01T00:00:00Z").elapsed, 0);
  assert.deepEqual(at("2026-12-23T00:00:00Z"), { days: 0, elapsed: 1 });
});
