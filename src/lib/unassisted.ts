type Point = { date: unknown; load_type: string; metric_value: number };

/** Done with no help at all, at bodyweight or heavier. An attempt with no reps doesn't count. */
export function doneUnassisted(history: readonly Point[]): boolean {
  return history.some((h) => h.load_type !== "assisted" && Number(h.metric_value) > 0);
}

/** Most reps at bodyweight since `since`; null when there were none. */
export function bestBodyweight(history: readonly Point[], since: Date): number | null {
  const reps = history
    .filter((h) => h.load_type === "bodyweight" && Number(h.metric_value) > 0 && new Date(h.date as string) >= since)
    .map((h) => Number(h.metric_value));
  return reps.length ? Math.max(...reps) : null;
}
