import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { sql } from "../src/db/client";
import { logWorkout } from "../src/lib/log-workout";
import { POST } from "../src/app/api/mcp/route";

// Dates are this file's alone: test files run in parallel against the live DB.
const RECENT = "2099-09-01";
const OLD = "2019-03-04";
const DATES = [RECENT, OLD];
const KEY = "test-mcp-secret-get-prs";
const NEVER = "MCP never-logged lift";
const STALE = "MCP stale last-session lift";

function parseSse(body: string): { result?: { content?: Array<{ text?: string }>; isError?: boolean } } {
  const data = body.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
  assert.ok(data.length > 0, `MCP response was empty (${body.length} bytes)`);
  return JSON.parse(data);
}

async function callGetPrs(args: Record<string, unknown>) {
  const res = await POST(new Request(`http://test/api/mcp?key=${KEY}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_prs", arguments: args } }),
  }));
  const text = await res.text();
  assert.equal(res.status, 200, text);
  assert.ok(text.length > 0, "MCP tools/call returned 0 bytes");
  const msg = parseSse(text);
  assert.equal(msg.result?.isError, undefined, msg.result?.content?.[0]?.text);
  const payload = msg.result?.content?.[0]?.text ?? "";
  assert.ok(payload.length > 0, "get_prs returned empty text");
  return JSON.parse(payload) as Array<Record<string, unknown>>;
}

before(async () => {
  process.env.MCP_SECRET = KEY;
  await sql`insert into exercise (canonical_name, is_key) values (${NEVER}, false), (${STALE}, false)
            on conflict (canonical_name) do nothing`;
  await logWorkout({ date: RECENT, region: "U",
    entries: [{ exercise: "Push-ups", metric: 8, load_type: "added", load_value: 10, set_reps: [8, 7, 6] }] });
  await logWorkout({ date: OLD, region: "L",
    entries: [{ exercise: STALE, metric: 5, load_type: "external", load_value: 16 }] });
});

after(async () => {
  await sql`delete from entry where session_id in (select id from session where date in ${sql(DATES)})`;
  await sql`delete from session where date in ${sql(DATES)}`;
  await sql`delete from exercise where canonical_name in (${NEVER}, ${STALE})`;
  await sql.end();
});

test("get_prs default returns the key board with last_* fields", async () => {
  const rows = await callGetPrs({});
  assert.ok(rows.length >= 1);
  assert.ok(rows.length <= 10);
  const push = rows.find((r) => r.canonical_name === "Push-ups");
  assert.ok(push);
  assert.equal(Number(push.last_load), 10);
  assert.ok(push.last_date);
  assert.deepEqual(push.last_set_reps, [8, 7, 6]);
});

test("get_prs all:true returns every tracked lift, including never-logged and stale last sessions", async () => {
  const rows = await callGetPrs({ all: true });
  const key = await callGetPrs({});
  assert.ok(rows.length > key.length);
  const never = rows.find((r) => r.canonical_name === NEVER);
  assert.ok(never);
  assert.equal(never.last_date, null);
  assert.equal(never.last_metric, null);
  assert.equal(never.best_metric, null);
  const stale = rows.find((r) => r.canonical_name === STALE);
  assert.ok(stale, "expected a lift whose last session is older than 90 days");
  assert.equal(stale.best_metric, null);
  assert.equal(Number(stale.last_load), 16);
  assert.equal(new Date(stale.last_date as string).toISOString().slice(0, 10), OLD);
});
