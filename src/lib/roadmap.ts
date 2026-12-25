// The muscle-up roadmap's monthly checkpoints, mirrored from the generator
// skill's muscle-up-roadmap.md. The app cannot read that file — it ships with
// the skill, not the deploy — so this is a deliberate second copy. If the
// roadmap changes, both have to change; nothing here detects drift.
//
// The skill also gates negatives and ring dips. Those are left out here on
// purpose: the dashboard only follows the two lifts below.
//
// Steps are judged on all-time bests: once cleared, a step stays cleared.

export type MetricKey = "band" | "pullup";

export interface RoadmapMetric {
  key: MetricKey;
  label: string;
  /** One per checkpoint, in order. A range target is met at its floor. */
  targets: number[];
  format: (v: number) => string;
}

export const METRICS: RoadmapMetric[] = [
  {
    key: "band",
    label: "Assist on muscle-up",
    // Assistance is stored negative, so "less assisted" is numerically greater
    // and the same `achieved >= target` test works for both lifts.
    targets: [-15, -10, -10, 0],
    format: (v) => (v === 0 ? "no assist" : `${Math.abs(v)} kg`),
  },
  {
    key: "pullup",
    label: "Weighted pull-up",
    targets: [9, 12, 15, 18],
    format: (v) => `+${v} kg`,
  },
];

export const GOAL = "2026-12-31";

/** Best ever recorded for each metric; null where the lift has never been logged. */
export type Achieved = Record<MetricKey, { value: number; date: string } | null>;

export interface MetricStatus {
  metric: RoadmapMetric;
  achieved: { value: number; date: string } | null;
  /** One flag per checkpoint, in order. */
  cleared: boolean[];
  /** The first target not reached yet; null when all are. */
  next: number | null;
}

export function metricStatus(metric: RoadmapMetric, achieved: Achieved[MetricKey]): MetricStatus {
  const cleared = metric.targets.map((t) => achieved != null && achieved.value >= t);
  return { metric, achieved, cleared, next: metric.targets[cleared.indexOf(false)] ?? null };
}

export function roadmapStatus(achieved: Achieved): MetricStatus[] {
  return METRICS.map((m) => metricStatus(m, achieved[m.key]));
}
