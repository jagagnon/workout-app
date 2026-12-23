const DAY_MS = 86_400_000;

/** Whole days left until `goal`, and the share (0–1) of the start→goal window used up. */
export function countdown(start: Date, goal: Date, now: Date = new Date()): { days: number; elapsed: number } {
  const left = goal.getTime() - now.getTime();
  const span = goal.getTime() - start.getTime();
  return {
    days: Math.max(0, Math.ceil(left / DAY_MS)),
    elapsed: Math.min(1, Math.max(0, (now.getTime() - start.getTime()) / span)),
  };
}
