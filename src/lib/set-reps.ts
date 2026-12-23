import type { MetricType } from "./types";

export function topOfRange(reps?: string | null): number | null {
  const nums = reps?.match(/\d+/g);
  return nums?.length ? Number(nums[nums.length - 1]) : null;
}

export const blankSets = (n: number): Array<number | null> => Array.from({ length: n }, () => null);

// The numbers offered for one-tap entry: mostly at or under the target, since
// falling short is the common case, with a little room above it.
export function setKeys(aim: number, metric: MetricType): number[] {
  const step = metric === "reps" ? 1 : 5;
  const first = Math.max(step, aim - 4 * step);
  return Array.from({ length: 7 }, (_, i) => first + i * step);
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
