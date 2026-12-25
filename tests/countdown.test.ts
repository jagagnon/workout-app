import { test } from "node:test";
import assert from "node:assert/strict";
import { daysUntil } from "../src/lib/countdown";

const at = (iso: string) => daysUntil(new Date("2026-12-31T00:00:00Z"), new Date(iso));

test("a part day still counts as a day to go", () => {
  assert.equal(at("2026-12-29T00:00:00Z"), 2);
  assert.equal(at("2026-12-29T00:00:01Z"), 2);
  assert.equal(at("2026-12-30T23:59:59Z"), 1);
});

test("the goal day is 0, and later days are negative", () => {
  assert.equal(at("2026-12-31T00:00:00Z"), 0);
  assert.equal(at("2026-12-31T23:59:59Z"), 0);
  assert.equal(at("2027-01-01T00:00:00Z"), -1);
});
