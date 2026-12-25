const DAY_MS = 86_400_000;

/** Whole days until `goal`: 0 on the day itself, negative once it has passed. */
export function daysUntil(goal: Date, now: Date = new Date()): number {
  // `|| 0` turns the -0 that ceil gives on the day itself into 0.
  return Math.ceil((goal.getTime() - now.getTime()) / DAY_MS) || 0;
}
