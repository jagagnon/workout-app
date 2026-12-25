type Point = { date: unknown; load_type: string; load_value?: number | null; metric_value: number };

/**
 * No help at all: bodyweight, or a non-assisted set whose load is missing or
 * at least 0. Assisted 0 is the band coming off, so it counts too. An attempt
 * with no reps does not.
 */
export function isUnassisted(point: { load_type: string; load_value?: number | null }): boolean {
  if (point.load_type === "bodyweight") return true;
  const load = point.load_value == null ? null : Number(point.load_value);
  if (point.load_type === "assisted") return load != null && load >= 0;
  // added / external: unloaded (null) or any non-negative load.
  return load == null || load >= 0;
}

/** Done with no help at all, at bodyweight or heavier. An attempt with no reps doesn't count. */
export function doneUnassisted(history: readonly Point[]): boolean {
  return history.some((h) => Number(h.metric_value) > 0 && isUnassisted(h));
}

/** Most reps at bodyweight (or equivalent unloaded / zero-assist) since `since`; null when there were none. */
export function bestBodyweight(history: readonly Point[], since: Date): number | null {
  const reps = history
    .filter((h) => Number(h.metric_value) > 0 && isUnassisted(h) && (h.load_value == null || Number(h.load_value) === 0) && new Date(h.date as string) >= since)
    .map((h) => Number(h.metric_value));
  return reps.length ? Math.max(...reps) : null;
}
