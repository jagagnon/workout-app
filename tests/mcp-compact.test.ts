import { test } from "node:test";
import assert from "node:assert/strict";
import { compactMcp } from "../src/lib/mcp-compact";

test("compact MCP output drops nulls, shortens dates, and turns numeric strings into numbers", () => {
  const out = compactMcp({
    date: new Date("2026-12-22T00:00:00.000Z"),
    rpe: "8",
    notes: null,
    entries: [{
      exercise: "Push-ups",
      metric: "6",
      load_value: null,
      set_reps: ["6", "5"],
      skipped: false,
      notes: null,
    }],
  }) as Record<string, unknown>;

  assert.equal(out.date, "2026-12-22");
  assert.equal(out.rpe, 8);
  assert.equal("notes" in out, false);
  const entry = (out.entries as Array<Record<string, unknown>>)[0];
  assert.equal(entry.metric, 6);
  assert.deepEqual(entry.set_reps, [6, 5]);
  assert.equal("load_value" in entry, false);
  assert.equal("notes" in entry, false);
  assert.equal(entry.skipped, false);
});
