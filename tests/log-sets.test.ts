import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { sql } from "../src/db/client";
import { logWorkout } from "../src/lib/log-workout";
import { exerciseProgression, recentActuals, recentPerExercise } from "../src/lib/progress";

const DATE = "2099-08-01";
const LIFT = "Push-ups";
const clean = () => sql`delete from session where date = ${DATE}`;
before(async () => { await clean(); });
after(async () => { await clean(); await sql.end(); });

const log = (extra: object) => logWorkout({
  date: DATE, region: "U",
  entries: [{ exercise: LIFT, metric: 6, load_type: "bodyweight", ...extra }],
});

test("best set and set count come from the sets, not the claimed metric", async () => {
  const res = await log({ metric: 999, sets: 9, set_reps: [5, 5, 4], target_sets: 3, target_reps: "6" });
  assert.match(res.results[0].display, /5, 5, 4/);

  const [h] = await recentPerExercise([LIFT]);
  const p = h.points[0];
  assert.deepEqual(p.set_reps, [5, 5, 4]);
  assert.equal(Number(p.metric_value), 5);
  assert.equal(p.sets, 3);
  assert.equal(p.target_sets, 3);
  assert.equal(p.target_reps, "6");
});

test("the generator's reads carry the sets and the target", async () => {
  const [s] = await recentActuals("U", 1) as Array<{ entries: Array<Record<string, unknown>> }>;
  assert.deepEqual(s.entries[0].set_reps, [5, 5, 4]);
  assert.equal(s.entries[0].target_reps, "6");
  const prog = await exerciseProgression(LIFT) as unknown as Array<Record<string, unknown>>;
  assert.deepEqual(prog.at(-1)!.set_reps, [5, 5, 4]);
});

test("without per-set numbers the best set is stored as before", async () => {
  await log({ sets: 3 });
  const [h] = await recentPerExercise([LIFT]);
  assert.equal(h.points[0].set_reps, null);
  assert.equal(Number(h.points[0].metric_value), 6);
  assert.equal(h.points[0].sets, 3);
});

test("a skipped lift keeps no sets", async () => {
  await log({ metric: 0, set_reps: [5], skipped: true });
  const [row] = await sql`
    select e.set_reps from entry e join session s on s.id = e.session_id where s.date = ${DATE}`;
  assert.equal(row.set_reps, null);
});
