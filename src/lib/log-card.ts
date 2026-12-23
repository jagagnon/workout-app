import type { HistoryPoint } from "./progress";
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
  sets: string;
  reps: string;
  load_type: LoadType;
  load_value: string;   // always entered positive; assisted is negated on submit
  metric_type: MetricType;
  skipped: boolean;
  note: string;
};

export function topOfRange(reps?: string | null): string | null {
  const nums = reps?.match(/\d+/g);
  return nums?.length ? nums[nums.length - 1] : null;
}

type Defaults = { default_load_type: LoadType; primary_metric: MetricType };

// Sets and reps belong to the slot, so they carry over to the new lift. The cue,
// tempo, load and typed note belong to the old lift, so they don't. The load is
// left empty for applyLatest to fill once the new lift's actuals arrive.
export function swapCard(c: Card, name: string, reg?: Defaults): Card {
  if (c.planned?.exercise === name) {
    const { presc, load_type, load_value, metric_type } = c.planned;
    return {
      ...c, exercise: name, presc, load_type, load_value, metric_type, note: "",
      sets: presc.sets != null ? String(presc.sets) : "",
      reps: topOfRange(presc.reps) ?? "",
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
    sets: presc?.sets != null ? String(presc.sets) : "",
    reps: topOfRange(presc?.reps) ?? "",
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
  if (last.metric_type === c.metric_type && swapped.reps === "" && c.reps === "") {
    out.reps = String(last.metric_value);
  }
  if (swapped.sets === "" && c.sets === "" && last.sets != null) out.sets = String(last.sets);
  return out;
}
