import type { HistoryPoint } from "./progress";
import { blankSets, topOfRange } from "./set-reps";
import type { LoadType, MetricType } from "./types";

export type Prescription = {
  sets: number | null; reps: string | null; tempo: string | null; cue: string | null;
};

// What a card held when the plan loaded, so swapping away and back restores it.
export type Planned = {
  exercise: string;
  presc: Prescription;
  load_type: LoadType;
  load_value: string;
  metric_type: MetricType;
};

export type Card = {
  key: string;
  block: string | null;
  label: string | null;
  exercise: string;
  // The prescription, kept verbatim so the delta against what was done stays visible.
  presc: Prescription | null;
  // Absent on added cards, and on drafts saved before this field existed.
  planned?: Planned;
  // One slot per set, null until he marks it. Nothing is a result until it's tapped.
  setReps: Array<number | null>;
  // What the first tap on a set records: the top of the target range, or his
  // last best set when nothing was prescribed.
  aim: number;
  load_type: LoadType;
  load_value: string;   // always entered positive; assisted is negated on submit
  metric_type: MetricType;
  skipped: boolean;
  note: string;
};

const DEFAULT_SETS = 3;
const DEFAULT_AIM: Record<MetricType, number> = { reps: 8, seconds: 30, meters: 20 };

export function freshSets(
  presc: { sets: number | null; reps: string | null } | null, metric: MetricType, last?: HistoryPoint,
): Pick<Card, "setReps" | "aim"> {
  const lastBest = last?.metric_type === metric ? Number(last.metric_value) : 0;
  return {
    setReps: blankSets(presc?.sets || last?.sets || DEFAULT_SETS),
    aim: topOfRange(presc?.reps) || lastBest || DEFAULT_AIM[metric],
  };
}

export const doneSets = (c: Card): number[] => c.setReps.filter((r): r is number => r != null);

// Drafts saved before sets were logged one by one held a single pre-filled
// number. It can't be told apart from a result, so those sets start unmarked.
export function upgradeDraft(c: Card & { sets?: string; reps?: string }): Card {
  if (Array.isArray(c.setReps)) return c;
  const { sets, reps, ...rest } = c;
  const fresh = freshSets(c.presc, c.metric_type);
  return {
    ...rest,
    setReps: Number(sets) ? blankSets(Number(sets)) : fresh.setReps,
    aim: Number(reps) || fresh.aim,
  };
}

type Defaults = { default_load_type: LoadType; primary_metric: MetricType };

// The target belongs to the slot, so it carries over to the new lift. The cue,
// tempo, load, marked sets and typed note belong to the old lift, so they don't. The load is
// left empty for applyLatest to fill once the new lift's actuals arrive.
export function swapCard(c: Card, name: string, reg?: Defaults): Card {
  if (c.planned?.exercise === name) {
    const { presc, load_type, load_value, metric_type } = c.planned;
    return {
      ...c, exercise: name, presc, load_type, load_value, metric_type, note: "",
      ...freshSets(presc, metric_type),
    };
  }
  const base = c.planned?.presc ?? c.presc;
  const metric_type = reg?.primary_metric ?? "reps";
  // "6-8" reps means nothing to a lift measured in seconds.
  const sameMetric = metric_type === (c.planned?.metric_type ?? c.metric_type);
  const presc = base && {
    sets: base.sets, reps: sameMetric ? base.reps : null, tempo: null, cue: null,
  };
  return {
    ...c, exercise: name, presc, metric_type, note: "",
    load_type: reg?.default_load_type ?? "bodyweight",
    load_value: "",
    ...freshSets(presc, metric_type),
  };
}

// Fills what swapCard left open from the lift's most recent result. `swapped` is
// the card as the swap left it: a card swapped again since, or a field edited
// while the request was in flight, is left alone.
export function applyLatest(c: Card, swapped: Card, last?: HistoryPoint): Card {
  if (!last || c.exercise !== swapped.exercise || c.planned?.exercise === c.exercise) return c;
  const out = { ...c };
  if (c.load_value === "" && c.load_type === swapped.load_type) {
    out.load_type = last.load_type as LoadType;
    out.load_value = last.load_value != null ? String(Math.abs(last.load_value)) : "";
  }
  // The prescription still wins where there is one; see freshSets.
  if (!doneSets(c).length && c.setReps.length === swapped.setReps.length) {
    Object.assign(out, freshSets(c.presc, c.metric_type, last));
  }
  return out;
}
