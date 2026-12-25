import { sql } from "../db/client";
import { resolveSessionDate } from "./calendar-date";
import { matchExercise, type ExerciseRow } from "./exercises";
import { formatLoad, normalizeLoad } from "./load";
import { parsePlanBody } from "./plan-body";
import { planForDate } from "./plans";
import type { LogInput, PlanItem } from "./types";

export interface EntryResult {
  input: LogInput["entries"][number];
  exercise_id: number | null;
  canonical_name: string | null;
  resolution: string;
  candidates?: string[];
  written: boolean;
  is_pr: boolean;
  display: string;
}
export interface LogResult {
  date: string;
  session_id: number | null;
  results: EntryResult[];
}

export async function logWorkout(input: LogInput): Promise<LogResult> {
  const date = resolveSessionDate(input);
  const registry = (await sql`
    select id, canonical_name, aliases from exercise
  `) as unknown as ExerciseRow[];

  const [sessionRow] = await sql`
    insert into session (date, region, type, notes, rpe)
    values (${date}, ${input.region ?? null}, ${input.type ?? null}, ${null},
            ${input.rpe ?? null})
    on conflict (date, region) do update set
      type    = coalesce(excluded.type, session.type),
      rpe     = coalesce(excluded.rpe, session.rpe)
    returning id
  `;
  const session_id = sessionRow.id as number;

  const plan = input.region ? await planForDate(date, input.region) : await planForDate(date);
  const planned: PlanItem[] = plan?.items?.length ? plan.items : parsePlanBody(plan?.body);

  const results: EntryResult[] = [];
  for (const raw of input.entries) {
    const load = normalizeLoad(raw.load_type, raw.load_value);
    const e = { ...raw, load_type: load.load_type, load_value: load.load_value };
    const m = matchExercise(e.exercise, registry);
    // Never auto-write a fuzzy guess — surface it for confirmation so a wrong
    // match (e.g. "Ring muscle-up row" -> "Muscle-up") can't silently corrupt data.
    if (m.exercise_id == null || m.resolution === "fuzzy") {
      const guess = m.resolution === "fuzzy" ? m.canonical_name : null;
      results.push({
        input: e, exercise_id: null, canonical_name: null,
        resolution: "needs_confirmation",
        candidates: guess ? [guess, ...(m.candidates ?? [])] : m.candidates,
        written: false, is_pr: false,
        display: `${e.exercise} (needs confirmation${guess ? ` — did you mean ${guess}?` : ""})`,
      });
      continue;
    }

    // The sets are the record; the best one and the count follow from them, so the
    // two can never disagree. A set of nothing is a set that wasn't done.
    const setReps = e.skipped ? [] : (e.set_reps ?? []).filter((r) => r > 0);
    const metric = setReps.length ? Math.max(...setReps) : e.metric;
    const sets = setReps.length ? setReps.length : e.sets ?? null;

    const slot = planned.find((item) => {
      const hit = matchExercise(item.exercise, registry);
      return hit.canonical_name === m.canonical_name;
    });
    const target_sets = e.target_sets ?? slot?.sets ?? null;
    const target_reps = e.target_reps ?? slot?.reps ?? null;

    const [prRow] = await sql`
      select
        max(load_value) filter (where load_type in ('added','external') and load_value is not null) as max_added,
        max(load_value) filter (where load_type = 'assisted') as min_assist,
        max(metric_value) as max_metric
      from entry where exercise_id = ${m.exercise_id} and skipped = false
    `;
    // A skipped exercise is not a result: never a PR, whatever numbers came along.
    // Unloaded added/external (null kg) is scored like bodyweight: more reps is the PR.
    const unloaded = e.load_type === "bodyweight" || e.load_value == null;
    const isPr = e.skipped ? false :
      !unloaded && (e.load_type === "added" || e.load_type === "external")
        ? prRow.max_added == null || e.load_value! > Number(prRow.max_added)
      : !unloaded && e.load_type === "assisted"
        ? e.load_value != null && (prRow.min_assist == null || e.load_value > Number(prRow.min_assist))
      : (prRow.max_metric == null || metric > Number(prRow.max_metric));

    await sql`
      insert into entry (session_id, exercise_id, metric_type, metric_value,
                         load_type, load_value, load_unit, notes, sets, skipped,
                         set_reps, target_sets, target_reps)
      values (${session_id}, ${m.exercise_id}, ${e.metric_type ?? "reps"}, ${metric},
              ${e.load_type}, ${e.load_value ?? null}, ${e.load_unit ?? "kg"},
              ${e.notes ?? null}, ${sets}, ${e.skipped ?? false},
              ${setReps.length ? setReps : null}::numeric[], ${target_sets}, ${target_reps})
      on conflict (session_id, exercise_id) do update set
        metric_type = excluded.metric_type, metric_value = excluded.metric_value,
        load_type = excluded.load_type, load_value = excluded.load_value,
        load_unit = excluded.load_unit, notes = excluded.notes,
        sets = excluded.sets, skipped = excluded.skipped,
        set_reps = excluded.set_reps, target_sets = excluded.target_sets,
        target_reps = excluded.target_reps
    `;

    results.push({
      input: e, exercise_id: m.exercise_id, canonical_name: m.canonical_name,
      resolution: m.resolution, written: true, is_pr: isPr,
      display: e.skipped
        ? `${m.canonical_name} — skipped`
        : `${m.canonical_name} ${setReps.length ? setReps.join(", ") : metric} @ ${formatLoad(e.load_type, e.load_value, e.load_unit ?? "kg")}`,
    });
  }

  return { date, session_id, results };
}
