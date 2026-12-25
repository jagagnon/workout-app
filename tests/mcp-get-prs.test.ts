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
const UPPER = "MCP upper-only lift";
const LOWER = "MCP lower-only lift";
const CORE = "MCP core lift";
const EXTRA = [NEVER, STALE, UPPER, LOWER, CORE];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MCP_PAYLOAD_LIMIT = 30_000;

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
  return { rows: JSON.parse(payload) as Array<Record<string, unknown>>, payload };
}

function assertCompact(rows: Array<Record<string, unknown>>) {
  for (const row of rows) {
    assert.equal(typeof row.canonical_name, "string");
    assert.ok(row.exercise_id != null);
    for (const [key, value] of Object.entries(row)) {
      assert.notEqual(value, null, `${row.canonical_name}.${key} should be omitted when null`);
      assert.notEqual(value, undefined, `${row.canonical_name}.${key} should be omitted when undefined`);
    }
    if ("last_date" in row) {
      assert.match(String(row.last_date), DAY, `${row.canonical_name} last_date should be YYYY-MM-DD`);
    }
  }
}

async function namesForRegion(region: "U" | "L") {
  const rows = await sql`
    select canonical_name from exercise
    where region is null or region = 'core' or region = ${region}`;
  return new Set(rows.map((r) => r.canonical_name as string));
}

before(async () => {
  process.env.MCP_SECRET = KEY;
  await sql`insert into exercise (canonical_name, is_key, region) values
              (${NEVER}, false, null),
              (${STALE}, false, 'L'),
              (${UPPER}, false, 'U'),
              (${LOWER}, false, 'L'),
              (${CORE}, false, 'core')
            on conflict (canonical_name) do update set region = excluded.region`;
  await logWorkout({ date: RECENT, region: "U",
    entries: [{ exercise: "Push-ups", metric: 8, load_type: "added", load_value: 10, set_reps: [8, 7, 6] }] });
  await logWorkout({ date: OLD, region: "L",
    entries: [{ exercise: STALE, metric: 5, load_type: "external", load_value: 16 }] });
});

after(async () => {
  await sql`delete from entry where session_id in (select id from session where date in ${sql(DATES)})`;
  await sql`delete from session where date in ${sql(DATES)}`;
  await sql`delete from exercise where canonical_name in ${sql(EXTRA)}`;
  await sql.end();
});

test("get_prs default returns the key board with last_* fields", async () => {
  const { rows } = await callGetPrs({});
  assert.ok(rows.length >= 1);
  assert.ok(rows.length <= 10);
  assertCompact(rows);
  const push = rows.find((r) => r.canonical_name === "Push-ups");
  assert.ok(push);
  assert.equal(Number(push.last_load), 10);
  assert.ok(push.last_date);
  assert.deepEqual(push.last_set_reps, [8, 7, 6]);
});

test("get_prs all:true omits null keys, shortens last_date, and stays under 30 KB", async () => {
  const { rows, payload } = await callGetPrs({ all: true });
  const { rows: key } = await callGetPrs({});
  assert.ok(rows.length > key.length);
  assertCompact(rows);
  assert.ok(payload.length < MCP_PAYLOAD_LIMIT, `get_prs all:true payload is ${payload.length} bytes`);

  const never = rows.find((r) => r.canonical_name === NEVER);
  assert.ok(never);
  assert.equal("last_date" in never, false);
  assert.equal("last_metric" in never, false);
  assert.equal("best_metric" in never, false);

  const stale = rows.find((r) => r.canonical_name === STALE);
  assert.ok(stale, "expected a lift whose last session is older than 90 days");
  assert.equal("best_metric" in stale, false);
  assert.equal(Number(stale.last_load), 16);
  assert.equal(stale.last_date, OLD);
});

test("get_prs region U and L return that day plus core and untagged lifts", async () => {
  const { rows: all } = await callGetPrs({ all: true });
  const { rows: upper, payload: upperPayload } = await callGetPrs({ all: true, region: "U" });
  const { rows: lower, payload: lowerPayload } = await callGetPrs({ all: true, region: "L" });
  const expectU = await namesForRegion("U");
  const expectL = await namesForRegion("L");

  assert.deepEqual(new Set(upper.map((r) => r.canonical_name as string)), expectU);
  assert.deepEqual(new Set(lower.map((r) => r.canonical_name as string)), expectL);
  assert.ok(upper.length < all.length);
  assert.ok(lower.length < all.length);
  assert.ok(upperPayload.length < MCP_PAYLOAD_LIMIT);
  assert.ok(lowerPayload.length < MCP_PAYLOAD_LIMIT);

  assert.ok(upper.some((r) => r.canonical_name === UPPER));
  assert.ok(upper.some((r) => r.canonical_name === CORE));
  assert.ok(upper.some((r) => r.canonical_name === NEVER));
  assert.equal(upper.find((r) => r.canonical_name === LOWER), undefined);

  assert.ok(lower.some((r) => r.canonical_name === LOWER));
  assert.ok(lower.some((r) => r.canonical_name === CORE));
  assert.ok(lower.some((r) => r.canonical_name === NEVER));
  assert.ok(lower.some((r) => r.canonical_name === STALE));
  assert.equal(lower.find((r) => r.canonical_name === UPPER), undefined);
});
