import type { Achieved, MetricKey } from "./roadmap";
import { sql } from "../db/client";
import { storedKey } from "./calendar-date";
import { isRetired } from "./retired";

export async function exerciseProgression(canonicalName: string) {
  return (await sql`
    select s.date, s.type as stimulus, e.metric_value, e.metric_type, e.load_type, e.load_value, e.load_unit,
           e.sets, to_json(e.set_reps) as set_reps, e.target_sets, e.target_reps
    from entry e
    join session s on s.id = e.session_id
    join exercise x on x.id = e.exercise_id
    where x.canonical_name = ${canonicalName} and e.skipped = false
    order by s.date asc
  `) as unknown as Array<{ date: string; stimulus: string | null; metric_value: number; load_value: number | null }>;
}

export async function muscleUpLadder() {
  return (await sql`
    select s.date, e.load_value, e.load_type, e.metric_value
    from entry e
    join session s on s.id = e.session_id
    join exercise x on x.id = e.exercise_id
    where x.canonical_name = 'Muscle-up' and e.skipped = false
    order by s.date asc
  `) as unknown as Array<{ date: string; load_value: number | null; load_type: string; metric_value: number }>;
}

export async function stalledLifts(n = 3) {
  return (await sql`
    with ranked as (
      select x.canonical_name, s.date, e.load_value, e.load_type,
             row_number() over (partition by e.exercise_id order by s.date desc) as rn
      from entry e
      join session s on s.id = e.session_id
      join exercise x on x.id = e.exercise_id
      where e.load_type in ('added','external') and e.skipped = false
    )
    select canonical_name,
           max(load_value) as recent_best,
           count(*) as sessions
    from ranked
    where rn <= ${n}
    group by canonical_name
    having count(*) >= ${n}
       and max(load_value) = min(load_value)
  `) as unknown as Array<{ canonical_name: string; recent_best: number; sessions: number }>;
}

export const BEST_SET_WINDOW_DAYS = 90;

export async function prBoard(includeAll = false, region?: "U" | "L") {
  // Default: key lifts only (the visual board). includeAll drops the filter so the
  // generator can autoregulate off every tracked lift; un-logged ones come back null.
  // region, when set, keeps that day's lifts plus core and untagged ones — the same
  // set /log offers — so Upper/Lower generation does not pull the other day's board.
  //
  // The load columns stay all-time: they are PRs, and a PR does not expire.
  // `best_metric` is a different thing and used to be computed the same way —
  // max(metric_value) over every entry ever — which made it three unrelated
  // maxima on one row. It reported 7 chin-ups beside +12.5kg when the 7 came
  // from a +7.5kg session and a bodyweight one, and it sat on 4 muscle-ups from
  // June while the assist fell 15kg, because more reps always wins and an
  // unloaded set outranks a heavier one.
  //
  // It now names one set that actually happened: the most reps at the heaviest
  // load carried in the last 90 days, with that load alongside so the pairing is
  // visible rather than implied. An exercise not trained in the window has no
  // current best and reports null. The `last_*` columns cover that case: the most
  // recent session however old, with its date, so a lift coming back after a long
  // break is anchored to what was really done and how long ago that was.
  const rows = (await sql`
    with recent as (
      select e.exercise_id, e.metric_value, e.load_type, e.load_value
      from entry e
      join session s on s.id = e.session_id
      where e.skipped = false
        and s.date >= current_date - ${BEST_SET_WINDOW_DAYS}::int
    ),
    -- Heaviest load carried recently. Assistance is stored negative, so max()
    -- is "least assisted" there and "heaviest" everywhere else. Null means the
    -- exercise was only ever done unloaded in the window.
    top_load as (
      select exercise_id,
             max(load_value) filter (
               where load_value is not null
                 and load_type in ('added','external','assisted')
             ) as load_value
      from recent group by exercise_id
    ),
    best as (
      select r.exercise_id,
             max(r.metric_value) as best_metric,
             t.load_value as best_load,
             -- At one exact load_value the load_type is determined (-20 is
             -- assisted, +12.5 is added); min() just picks it deterministically.
             min(r.load_type) as best_load_type
      from recent r
      join top_load t on t.exercise_id = r.exercise_id
      -- Null load is unloaded, whether the row was stored as bodyweight or as
      -- external/added with an empty kg. Those sets still earn a 90-day best.
      where (t.load_value is null and r.load_value is null)
         or (t.load_value is not null and r.load_value = t.load_value)
      group by r.exercise_id, t.load_value
    ),
    latest as (
      select distinct on (e.exercise_id) e.exercise_id, s.date, e.metric_value, e.metric_type,
             e.load_type, e.load_value, e.set_reps
      from entry e
      join session s on s.id = e.session_id
      where e.skipped = false
      order by e.exercise_id, s.date desc, e.id desc
    )
    select e.id as exercise_id, e.canonical_name,
           p.max_added_load, p.min_assist_load, p.max_metric,
           b.best_metric, b.best_load, b.best_load_type,
           l.date as last_date, l.metric_value as last_metric, l.metric_type as last_metric_type,
           l.load_type as last_load_type, l.load_value as last_load, to_json(l.set_reps) as last_set_reps
    from exercise e
    left join v_prs p on p.exercise_id = e.id
    left join best b on b.exercise_id = e.id
    left join latest l on l.exercise_id = e.id
    where true
    ${includeAll ? sql`` : sql`and e.is_key`}
    ${region ? sql`and (e.region is null or e.region = 'core' or e.region = ${region})` : sql``}
    order by e.canonical_name
  `) as unknown as Array<Record<string, unknown>>;
  // postgres.js rows carry Date instances. The MCP tool JSON.stringifies the
  // board, so emit plain objects with ISO last_date values.
  return rows.map((r) => {
    const last = r.last_date;
    const row: Record<string, unknown> = {
      ...r,
      last_date: last instanceof Date ? last.toISOString() : last ?? null,
    };
    if (isRetired(r.canonical_name as string)) row.retired = true;
    return row;
  });
}

// MCP clients drop oversized tool results. Strip null keys and shorten last_date
// so get_prs({ all: true }) stays well under that cap. The web board still uses
// prBoard() with explicit nulls.
export function compactPrRowsForMcp(rows: Array<Record<string, unknown>>) {
  return rows.map((row) => {
    const out: Record<string, unknown> = {
      exercise_id: row.exercise_id,
      canonical_name: row.canonical_name,
    };
    for (const [key, value] of Object.entries(row)) {
      if (key === "exercise_id" || key === "canonical_name") continue;
      if (value == null) continue;
      out[key] = key === "last_date" ? storedKey(value) : value;
    }
    return out;
  });
}

export async function allExercisePrs() {
  return (await sql`
    with history as (
      select e.exercise_id,
             json_agg(json_build_object(
               'date', s.date, 'load_type', e.load_type, 'load_value', e.load_value,
               'metric_value', e.metric_value, 'metric_type', e.metric_type
             ) order by s.date asc, e.id asc) as points
      from entry e
      join session s on s.id = e.session_id
      where e.skipped = false
      group by e.exercise_id
    )
    select
      x.id as exercise_id, x.canonical_name, x.is_key, x.region,
      p.max_added_load, p.min_assist_load, p.max_metric,
      h.points as history
    from exercise x
    join history h on h.exercise_id = x.id
    left join v_prs p on p.exercise_id = x.id
    order by x.is_key desc, x.canonical_name
  `) as unknown as Array<{
    exercise_id: number; canonical_name: string; is_key: boolean; region: string | null;
    max_added_load: number | null; min_assist_load: number | null; max_metric: number | null;
    history: Array<{ date: string; load_type: string; load_value: number | null; metric_value: number; metric_type: string }>;
  }>;
}

// The ladder shows load only, so a stale reading looks identical to a current one.
// Pair it with the date it came from and how many upper sessions have passed since.
export async function muscleUpContext() {
  const [row] = await sql`
    with last_mu as (
      select max(s.date) as d
      from entry e
      join session s on s.id = e.session_id
      join exercise x on x.id = e.exercise_id
      where x.canonical_name = 'Muscle-up' and e.skipped = false
    )
    select
      (select d from last_mu) as last_date,
      (select count(*) from session s
        where s.region = 'U' and s.date > (select d from last_mu))::int as upper_since
  `;
  return row as unknown as { last_date: string | null; upper_since: number };
}

// Skipped entries are NOT filtered out here (unlike every PR/progression query):
// a skip is an adherence signal the generator should see when autoregulating, so
// it rides along flagged rather than vanishing. Same for recentSessions below.
export async function recentActuals(
  region: "U" | "L",
  limit = 4,
  since?: string,
  until?: string,
) {
  return (await sql`
    select s.date, s.region, s.type, s.rpe,
           json_agg(json_build_object(
             'exercise', x.canonical_name, 'metric', e.metric_value, 'metric_type', e.metric_type,
             'load_type', e.load_type, 'load_value', e.load_value,
             'sets', e.sets, 'set_reps', e.set_reps, 'target_sets', e.target_sets,
             'target_reps', e.target_reps, 'skipped', e.skipped, 'notes', e.notes
           ) order by e.id) as entries
    from session s
    join entry e on e.session_id = s.id
    join exercise x on x.id = e.exercise_id
    where s.region = ${region}
    ${since ? sql`and s.date >= ${since}` : sql``}
    ${until ? sql`and s.date <= ${until}` : sql``}
    group by s.id
    order by s.date desc
    limit ${limit}
  `) as unknown as Array<Record<string, unknown>>;
}

// Feeds the dashboard calendar tile. Fetches a generous window (default 28d);
// the component does its own Monday-aligned 3-week grid and ignores rows
// outside it, so this just needs to cover that grid without exact alignment.
export async function recentCalendar(days = 28) {
  return (await sql`
    select date, region, type, rpe
    from session
    where date >= current_date - ${days}::int
    order by date asc
  `) as unknown as Array<{ date: string; region: string | null; type: string | null; rpe: number | null }>;
}

export interface HistoryPoint {
  date: string;
  metric_value: number;
  metric_type: string;
  load_type: string;
  load_value: number | null;
  sets: number | null;
  notes: string | null;
  // Null on entries logged before sets were recorded individually.
  set_reps?: number[] | null;
  target_sets?: number | null;
  target_reps?: string | null;
}

// Last N results for each of several lifts, newest first — the strip shown next
// to each input on /log. One round-trip for the whole session; never call this
// per exercise.
export async function recentPerExercise(names: string[], limit = 7) {
  if (!names.length) return [] as Array<{ canonical_name: string; points: HistoryPoint[] }>;
  return (await sql`
    with ranked as (
      select x.canonical_name, s.date, e.metric_value, e.metric_type,
             e.load_type, e.load_value, e.sets, e.notes,
             e.set_reps, e.target_sets, e.target_reps,
             row_number() over (partition by e.exercise_id order by s.date desc, e.id desc) as rn
      from entry e
      join session s on s.id = e.session_id
      join exercise x on x.id = e.exercise_id
      where x.canonical_name = any(${names}) and e.skipped = false
    )
    select canonical_name,
           json_agg(json_build_object(
             'date', date, 'metric_value', metric_value, 'metric_type', metric_type,
             'load_type', load_type, 'load_value', load_value,
             'sets', sets, 'notes', notes,
             'set_reps', set_reps, 'target_sets', target_sets, 'target_reps', target_reps
           ) order by date desc) as points
    from ranked
    where rn <= ${limit}
    group by canonical_name
  `) as unknown as Array<{ canonical_name: string; points: HistoryPoint[] }>;
}

export async function recentSessions(limit = 20) {
  return (await sql`
    select s.id, s.date, s.region, s.type, s.rpe, s.feel, s.mu_note,
           json_agg(json_build_object(
             'exercise', x.canonical_name, 'metric', e.metric_value, 'metric_type', e.metric_type,
             'load_type', e.load_type, 'load_value', e.load_value, 'unit', e.load_unit,
             'sets', e.sets, 'set_reps', e.set_reps, 'target_sets', e.target_sets,
             'target_reps', e.target_reps, 'skipped', e.skipped, 'notes', e.notes
           ) order by e.id) as entries
    from session s
    join entry e on e.session_id = s.id
    join exercise x on x.id = e.exercise_id
    group by s.id
    order by s.date desc
    limit ${limit}
  `) as unknown as Array<Record<string, unknown>>;
}

// Best ever per roadmap metric, with the date it was set. All-time by design:
// a cleared gate stays cleared (see src/lib/roadmap.ts). Each branch takes the
// single best row rather than a bare max() so the date travels with the value.
export async function roadmapAchieved() {
  const rows = (await sql`
    with logged as (
      select x.canonical_name as name, e.load_type, e.load_value,
             e.metric_type, e.metric_value, e.sets, s.date
      from entry e
      join exercise x on x.id = e.exercise_id
      join session s on s.id = e.session_id
      where e.skipped = false
    )
    -- Unassisted is the goal itself: bodyweight counts as 0, and so does any
    -- added weight or a dropped band (assisted 0). An attempt with no reps does not.
    (select 'band' as key, value, date from (
        select case
          when load_type = 'bodyweight' then 0
          when load_type = 'assisted' and load_value is not null and load_value >= 0 then 0
          when load_type <> 'assisted' and (load_value is null or load_value >= 0) then 0
          else least(load_value, 0)
        end as value, date
        from logged where name = 'Muscle-up' and metric_value > 0
      ) mu
      where value is not null
      order by value desc, date desc limit 1)
    union all
    -- Rep-qualified: the roadmap asks for +12-13kg *at 3-5 reps*, so a heavy
    -- single would not satisfy it and must not be read as if it did.
    (select 'pullup', load_value, date from logged
      where name = 'Pull-ups' and load_type in ('added','external')
        and load_value is not null and metric_value between 3 and 5
      order by load_value desc, date desc limit 1)
  `) as unknown as Array<{ key: MetricKey; value: string; date: string }>;

  const out: Achieved = { band: null, pullup: null };
  for (const r of rows) {
    out[r.key] = { value: Number(r.value), date: String(r.date) };
  }
  return out;
}
