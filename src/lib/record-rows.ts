export type HistoryPoint = {
  date: string; load_type: string; load_value: number | null;
  metric_value: number; metric_type: string;
};

const isLoaded = (h: HistoryPoint) => h.load_type === "added" || h.load_type === "external";
const isAssisted = (h: HistoryPoint) => h.load_type === "assisted";

/**
 * True when the lift's trend is its load (weight added, or assist coming off) rather
 * than its reps. Weight sometimes goes on a lift that is otherwise bodyweight, so added
 * load only counts once it dominates; a tie goes to the most recent session.
 */
export function trendsByLoad(history: HistoryPoint[]): boolean {
  if (history.some(isAssisted)) return true;
  const loaded = history.filter(isLoaded).length;
  const rest = history.length - loaded;
  return loaded > rest || (loaded > 0 && loaded === rest && isLoaded(history[history.length - 1]));
}

// A bodyweight set inside a loaded or assisted lift is a real point at 0 kg.
export function trendValue(h: HistoryPoint, byLoad: boolean): number | null {
  if (!byLoad) return Number(h.metric_value);
  if (h.load_type === "bodyweight") return 0;
  return h.load_value == null ? null : Number(h.load_value);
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
