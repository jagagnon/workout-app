export type HistoryPoint = {
  date: string; load_type: string; load_value: number | null;
  metric_value: number; metric_type: string;
};

const isLoaded = (h: HistoryPoint) => h.load_type === "added" || h.load_type === "external";
const isAssisted = (h: HistoryPoint) => h.load_type === "assisted";

/**
 * True when the lift's trend is its load (weight added, or assist coming off) rather
 * than its reps. Weight sometimes goes on a lift that is otherwise bodyweight, so added
 * load only counts once it dominates, overall or in the last three sessions; an overall
 * tie goes to the most recent session.
 */
export function trendsByLoad(history: HistoryPoint[]): boolean {
  if (history.some(isAssisted)) return true;
  if (history.slice(-3).filter(isLoaded).length >= 2) return true;
  const loaded = history.filter(isLoaded).length;
  const rest = history.length - loaded;
  return loaded > rest || (loaded > 0 && loaded === rest && isLoaded(history[history.length - 1]));
}

// A bodyweight set inside a loaded or assisted lift is a real point at 0 kg.
export function trendValue(h: HistoryPoint, byLoad: boolean): number | null {
  if (!byLoad) return Number(h.metric_value);
  if (h.load_type === "bodyweight" || h.load_value == null || Number(h.load_value) === 0) return 0;
  return Number(h.load_value);
}

/** The all-time best: the heaviest load (or least assist) and the most reps at it, else the most reps or time. */
export function bestSet(history: HistoryPoint[]): HistoryPoint {
  const byLoad = trendsByLoad(history);
  // An attempt that got no reps is not a best.
  const done = history.filter((h) => Number(h.metric_value) > 0);
  return (done.length ? done : history).reduce((best, h) => {
    const gain = byLoad ? (trendValue(h, true) ?? -Infinity) - (trendValue(best, true) ?? -Infinity) : 0;
    return gain > 0 || (!(gain < 0) && Number(h.metric_value) >= Number(best.metric_value)) ? h : best;
  });
}

/**
 * Whether a lift ever went up from one session to a later one: more weight or less assist,
 * or a longer hold or distance without dropping load. Any rise counts, so a heavy first
 * session or a light spell does not hide it. More reps alone do not: accessory reps are
 * held fixed on purpose, so they say nothing about progress.
 */
export function hasProgressed(history: HistoryPoint[]): boolean {
  const done = history
    .filter((h) => Number(h.metric_value) > 0)
    .map((h) => ({ load: trendValue(h, true), metric: Number(h.metric_value), timed: h.metric_type !== "reps" }))
    .filter((h): h is { load: number; metric: number; timed: boolean } => h.load != null);
  return done.some((later, i) => done.slice(0, i).some((earlier) =>
    later.load > earlier.load ||
    (later.timed && earlier.timed && later.load === earlier.load && later.metric > earlier.metric)));
}

const UNIT: Record<string, string> = { seconds: "s", meters: "m" };

export function fmtMetric(h: HistoryPoint): string {
  return `${Number(h.metric_value)}${UNIT[h.metric_type] ?? ""}`;
}

/** Signed: added weight is +, assist is a minus. A dumbbell's own weight takes no sign. */
export function fmtLoad(h: HistoryPoint): string {
  if (h.load_type === "bodyweight" || h.load_value == null || Number(h.load_value) === 0) return "BW";
  const v = Number(h.load_value);
  return h.load_type === "added" && v > 0 ? `+${v}` : `${v}`;
}
