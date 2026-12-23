import type { MetricType } from "./types";

export function topOfRange(reps?: string | null): number | null {
  const nums = reps?.match(/\d+/g);
  return nums?.length ? Number(nums[nums.length - 1]) : null;
}

export const blankSets = (n: number): Array<number | null> => Array.from({ length: n }, () => null);

// The numbers offered beside the target: what falling short usually looks like.
export function shortfalls(aim: number, metric: MetricType): number[] {
  const step = metric === "reps" ? 1 : 5;
  return [1, 2, 3].map((n) => aim - n * step).filter((n) => n > 0);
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
