import { setCells } from "../../lib/set-reps";

const UNIT: Record<string, string> = { seconds: "s", meters: "m" };

// What was done, set by set, against the target. Entries from before sets were
// recorded only have one number, often the target itself, so they carry an asterisk.
export function SetResult({ setReps, targetSets, targetReps, sets, metric, metricType, showTarget = true }: {
  setReps?: number[] | null;
  targetSets?: number | null;
  targetReps?: string | null;
  sets?: number | null;
  metric: number;
  metricType?: string | null;
  showTarget?: boolean;
}) {
  const unit = UNIT[metricType ?? ""] ?? "";
  if (!setReps?.length) {
    return <span className="set-result old">{sets ? `${sets} × ` : ""}{metric}{unit}*</span>;
  }
  return (
    <span className="set-result">
      {setCells(setReps, targetSets, targetReps).map((c, i) => (
        <span key={i} className={c.short ? "short" : undefined}>{c.text}</span>
      ))}
      {((showTarget && targetReps) || unit) && (
        <span className="target">{showTarget && targetReps ? `/ ${targetReps}` : ""}{unit}</span>
      )}
    </span>
  );
}
