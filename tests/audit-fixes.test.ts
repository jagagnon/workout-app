import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { sql } from "../src/db/client";
import { logWorkout } from "../src/lib/log-workout";
import { logPlan } from "../src/lib/plans";
import { prBoard, recentActuals, roadmapAchieved } from "../src/lib/progress";
import { deleteEntry } from "../src/lib/delete-entry";
import { POST } from "../src/app/api/mcp/route";

const YT = "Prone incline Y-T raises";
const DATES = ["2099-10-01", "2099-10-02", "2099-10-03", "2099-10-04", "2099-10-05", "2099-10-06"];
const KEY = "test-mcp-secret-audit";

function parseSse(body: string): { result?: { content?: Array<{ text?: string }>; isError?: boolean } } {
  const data = body.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
  return JSON.parse(data);
}

async function callTool(name: string, args: Record<string, unknown>) {
  const res = await POST(new Request(`http://test/api/mcp?key=${KEY}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  }));
  const text = await res.text();
  return parseSse(text);
}

before(async () => {
  process.env.MCP_SECRET = KEY;
  await sql`insert into exercise (canonical_name, aliases, default_load_type, is_key, region)
            values (${YT}, '{"Y-T raises"}', 'external', false, 'U')
            on conflict (canonical_name) do nothing`;
});

after(async () => {
  await sql`delete from entry where session_id in (select id from session where date in ${sql(DATES)})`;
  await sql`delete from session where date in ${sql(DATES)}`;
  await sql`delete from plan where date in ${sql(DATES)}`;
  await sql`delete from exercise where canonical_name = ${YT}`;
  await sql.end();
});

test("unloaded external work still gets a 90-day best set", async () => {
  await logWorkout({
    date: "2099-10-01", region: "U",
    entries: [{ exercise: YT, metric: 12, load_type: "external", load_value: null }],
  });
  const row = (await prBoard(true)).find((r) => r.canonical_name === YT);
  assert.ok(row);
  assert.equal(Number(row!.best_metric), 12);
  assert.equal(row!.best_load, null);
  const [stored] = await sql`
    select e.load_type, e.load_value from entry e
    join session s on s.id = e.session_id
    join exercise x on x.id = e.exercise_id
    where s.date = '2099-10-01' and x.canonical_name = ${YT}`;
  assert.equal(stored.load_type, "bodyweight");
  assert.equal(stored.load_value, null);
});

test("assisted 0 is stored as bodyweight and clears the unassisted muscle-up gate", async () => {
  const res = await logWorkout({
    date: "2099-10-02", region: "U",
    entries: [{ exercise: "Muscle-up", metric: 1, load_type: "assisted", load_value: 0 }],
  });
  assert.equal(res.results[0].written, true);
  const [stored] = await sql`
    select e.load_type, e.load_value from entry e
    join session s on s.id = e.session_id
    join exercise x on x.id = e.exercise_id
    where s.date = '2099-10-02' and x.canonical_name = 'Muscle-up'`;
  assert.equal(stored.load_type, "bodyweight");
  assert.equal(stored.load_value, null);
  const { band } = await roadmapAchieved();
  assert.equal(band?.value, 0);
});

test("log_workout fills omitted targets from that day's plan items", async () => {
  await logPlan({
    date: "2099-10-03", region: "U", stimulus: "Strength",
    body: "B1: Push-ups 3x8-10",
    items: [{ block: "B", label: "B1", exercise: "Push-ups", sets: 3, reps: "8-10" }],
  });
  await logWorkout({
    date: "2099-10-03", region: "U",
    entries: [{ exercise: "Push-ups", metric: 8, load_type: "bodyweight", set_reps: [8, 8, 7] }],
  });
  const [row] = await sql`
    select e.target_sets, e.target_reps from entry e
    join session s on s.id = e.session_id
    join exercise x on x.id = e.exercise_id
    where s.date = '2099-10-03' and x.canonical_name = 'Push-ups'`;
  assert.equal(row.target_sets, 3);
  assert.equal(row.target_reps, "8-10");
});

test("delete_entry removes the session when its last entry is gone", async () => {
  await logWorkout({
    date: "2099-10-04", region: "L",
    entries: [{ exercise: "Bulgarian split squat", metric: 8, load_type: "external", load_value: 20 }],
  });
  const gone = await deleteEntry("2099-10-04", "Bulgarian split squat", "L");
  assert.equal(gone.deleted, true);
  const sessions = await sql`select id from session where date = '2099-10-04'`;
  assert.equal(sessions.length, 0);
});

test("get_progress resolves aliases and errors on a missing name", async () => {
  await logWorkout({
    date: "2099-10-05", region: "U",
    entries: [{ exercise: "High pull-ups", metric: 3, load_type: "assisted", load_value: -10 }],
  });
  const ok = await callTool("get_progress", { exercise: "high pull" });
  assert.equal(ok.result?.isError, undefined, ok.result?.content?.[0]?.text);
  const rows = JSON.parse(ok.result?.content?.[0]?.text ?? "[]") as Array<Record<string, unknown>>;
  assert.ok(rows.length >= 1);
  assert.match(String(rows.at(-1)!.date), /^\d{4}-\d{2}-\d{2}$/);

  const miss = await callTool("get_progress", { exercise: "not a real lift xyz" });
  assert.equal(miss.result?.isError, true);
  assert.match(miss.result?.content?.[0]?.text ?? "", /no exercise matching/);

  const empty = await callTool("get_progress", {});
  assert.equal(empty.result?.isError, true);
});

test("get_recent_sessions compact output honours since/until", async () => {
  await logWorkout({
    date: "2099-10-06", region: "U", type: "Strength", rpe: 7,
    entries: [{ exercise: "Dips", metric: 6, load_type: "bodyweight", set_reps: [6, 6, 5] }],
  });
  const hit = await callTool("get_recent_sessions", { region: "U", since: "2099-10-06", until: "2099-10-06" });
  const rows = JSON.parse(hit.result?.content?.[0]?.text ?? "[]") as Array<Record<string, unknown>>;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].date, "2099-10-06");
  assert.equal(rows[0].rpe, 7);
  const entry = (rows[0].entries as Array<Record<string, unknown>>)[0];
  assert.equal("notes" in entry, false);
  assert.deepEqual(entry.set_reps, [6, 6, 5]);

  const miss = await callTool("get_recent_sessions", { region: "U", since: "2099-10-07", until: "2099-10-08" });
  assert.deepEqual(JSON.parse(miss.result?.content?.[0]?.text ?? "[]"), []);

  const recent = await recentActuals("U", 1);
  assert.ok(recent[0].date);
});
