export type HistoryPoint = {
  date: string; load_type: string; load_value: number | null;
  metric_value: number; metric_type: string;
};

export type Bucket = "added" | "reps" | "hold" | "distance";

function dominant<T>(items: T[], of: (t: T) => string): string | null {
  const counts = new Map<string, number>();
  for (const i of items) {
    const k = of(i);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  let best: { k: string; n: number } | null = null;
  for (const [k, n] of counts) if (!best || n > best.n) best = { k, n };
  return best?.k ?? null;
}

const isLoaded = (h: HistoryPoint) => h.load_type === "added" || h.load_type === "external";
const isAssisted = (h: HistoryPoint) => h.load_type === "assisted";

// A lift's logged mode isn't fixed: weight sometimes goes on a lift that is otherwise
// bodyweight, or the reverse. Classify by whichever dominates (ties go to the most
// recent session), so one outlier can't lock the wrong one in. Assist is bodyweight
// work with a negative load, not a kind of its own.
export function bucketFor(history: HistoryPoint[]): Bucket {
  const loaded = history.filter(isLoaded).length;
  const rest = history.length - loaded;
  if (loaded > rest || (loaded > 0 && loaded === rest && isLoaded(history[history.length - 1]))) return "added";

  // Unloaded work is told apart by its unit.
  const metric = dominant(history, (h) => h.metric_type);
  return metric === "seconds" ? "hold" : metric === "meters" ? "distance" : "reps";
}

/** True when the lift's trend is its load (weight added, or assist coming off) rather than its reps. */
export function trendsByLoad(history: HistoryPoint[], bucket: Bucket): boolean {
  return bucket === "added" || history.some(isAssisted);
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
