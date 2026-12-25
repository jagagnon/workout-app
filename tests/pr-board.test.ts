import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { sql } from "../src/db/client";
import { logWorkout } from "../src/lib/log-workout";
import { prBoard } from "../src/lib/progress";
import { isRetired } from "../src/lib/retired";

// Dates are this file's alone: test files run in parallel processes against the
// live DB, so a shared date would collide on `unique (date, region)`.
const RECENT_BW = "2099-08-01";
const RECENT_LOADED = "2099-08-03";
const OLD = "2019-01-05"; // deliberately outside the 90-day best-set window
let rested: string; // a lift whose only session is the old one
const DATES = [RECENT_BW, RECENT_LOADED, OLD];

before(async () => {
  // More reps, no load — the set the old max(metric_value) would have picked.
  await logWorkout({ date: RECENT_BW, region: "U",
    entries: [{ exercise: "Push-ups", metric: 30, load_type: "bodyweight" }] });
  // Fewer reps, heaviest recent load — the set that should win.
  await logWorkout({ date: RECENT_LOADED, region: "U",
    entries: [{ exercise: "Push-ups", metric: 4, load_type: "added", load_value: 20 }] });
  // Heavier still, but long past: a PR for the load column, invisible to Best set.
  await logWorkout({ date: OLD, region: "U",
    entries: [{ exercise: "Push-ups", metric: 9, load_type: "added", load_value: 40 }] });
  const [x] = await sql`
    select canonical_name from exercise x
    where not exists (select 1 from entry e where e.exercise_id = x.id) order by x.id desc limit 1`;
  rested = x.canonical_name as string;
  await logWorkout({ date: OLD, region: "U",
    entries: [{ exercise: rested, metric: 6, load_type: "external", load_value: 14 }] });
});

after(async () => {
  await sql`delete from entry where session_id in (select id from session where date in ${sql(DATES)})`;
  await sql`delete from session where date in ${sql(DATES)}`;
  await sql.end();
});

async function pushUps() {
  const row = (await prBoard(true)).find((r) => r.canonical_name === "Push-ups");
  assert.ok(row, "Push-ups should be on the board");
  return row;
}

test("best set is the most reps at the heaviest recent load, not the most reps", async () => {
  const row = await pushUps();
  assert.equal(Number(row.best_metric), 4);
  assert.equal(Number(row.best_load), 20);
  assert.equal(row.best_load_type, "added");
});

test("a set outside the window sets the load PR but never the best set", async () => {
  const row = await pushUps();
  // The load column is all-time, so the long-past 40kg still holds the PR...
  assert.equal(Number(row.max_added_load), 40);
  // ...while the best set ignores it, and reports neither its load nor its reps.
  assert.notEqual(Number(row.best_load), 40);
  assert.notEqual(Number(row.best_metric), 9);
});

test("a lift not trained for years still reports its last session, with the date", async () => {
  const row = (await prBoard(true)).find((r) => r.canonical_name === rested)!;
  assert.equal(row.best_metric, null);
  assert.equal(Number(row.last_metric), 6);
  assert.equal(Number(row.last_load), 14);
  assert.equal(new Date(row.last_date as string).toISOString().slice(0, 10), OLD);
});

test("the last session is the newest one, not the heaviest", async () => {
  const row = await pushUps();
  assert.equal(Number(row.last_load), 20);
});

test("a retired lift is marked, and only that lift", async () => {
  const rows = await prBoard(true);
  assert.equal(rows.find((r) => r.canonical_name === "Push-ups")!.retired, undefined);
  for (const r of rows) assert.equal(r.retired === true, isRetired(r.canonical_name as string));
  assert.equal(isRetired("Poliquin step-down"), true);
});

test("the default board stays the key lifts, and all:true includes every tracked lift", async () => {
  const key = await prBoard(false);
  const all = await prBoard(true);
  assert.ok(key.length >= 1);
  assert.ok(all.length > key.length);
  assert.ok(key.every((r) => all.some((a) => a.canonical_name === r.canonical_name)));
  const encoded = JSON.stringify(all);
  assert.ok(encoded.length > 2);
  assert.equal(JSON.parse(encoded).length, all.length);
});

test("prBoard keeps explicit nulls for the web app", async () => {
  const name = "PR board never-logged lift";
  await sql`insert into exercise (canonical_name, is_key) values (${name}, false)
            on conflict (canonical_name) do nothing`;
  try {
    const row = (await prBoard(true)).find((r) => r.canonical_name === name);
    assert.ok(row);
    assert.equal("best_metric" in row, true);
    assert.equal("last_date" in row, true);
    assert.equal(row.best_metric, null);
    assert.equal(row.last_date, null);
  } finally {
    await sql`delete from exercise where canonical_name = ${name}`;
  }
});

test("a lift that has never been logged comes back with null last_* fields", async () => {
  const name = "PR board never-logged lift";
  await sql`insert into exercise (canonical_name, is_key) values (${name}, false)
            on conflict (canonical_name) do nothing`;
  try {
    const row = (await prBoard(true)).find((r) => r.canonical_name === name);
    assert.ok(row);
    assert.equal(row.best_metric, null);
    assert.equal(row.last_date, null);
    assert.equal(row.last_metric, null);
    assert.equal(row.last_set_reps, null);
    const key = await prBoard(false);
    assert.equal(key.find((r) => r.canonical_name === name), undefined);
  } finally {
    await sql`delete from exercise where canonical_name = ${name}`;
  }
});
