import type { MetricType } from "./types";

export function topOfRange(reps?: string | null): number | null {
  const nums = reps?.match(/\d+/g);
  return nums?.length ? Number(nums[nums.length - 1]) : null;
}

export const blankSets = (n: number): Array<number | null> => Array.from({ length: n }, () => null);

// Untapped → the target → one less each tap → back to untapped. Falling short by
// a rep or two is the common case, so it has to be the cheap one. Holds and
// distances drop by 5, since nobody taps their way from 30s to 22s.
export function tapSet(value: number | null, aim: number, metric: MetricType): number | null {
  if (value == null) return aim;
  const next = value - (metric === "reps" ? 1 : 5);
  return next > 0 ? next : null;
}

export type SetCell = { text: string; short: boolean };

// One cell per set, plus a dash for each prescribed set that wasn't done.
// "Short" is below the top of the range: the top is what earns a progression.
export function setCells(
  setReps: number[], targetSets?: number | null, targetReps?: string | null,
): SetCell[] {
  const top = topOfRange(targetReps);
  const done = setReps.map((r) => ({ text: String(Number(r)), short: top != null && Number(r) < top }));
  const missing = Math.max(0, (targetSets ?? 0) - setReps.length);
  return [...done, ...Array.from({ length: missing }, () => ({ text: "–", short: true }))];
}
