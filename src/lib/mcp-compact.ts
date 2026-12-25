import { storedKey } from "./calendar-date";

const DATE_KEYS = new Set(["date", "last_date", "created_at"]);
const NUMBER_KEYS = new Set([
  "exercise_id", "metric", "metric_value", "load_value", "load", "sets",
  "target_sets", "rpe", "best_metric", "best_load", "last_metric", "last_load",
  "max_added_load", "min_assist_load", "max_metric", "reps",
]);

function asNumber(value: unknown): unknown {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value !== "" && Number.isFinite(Number(value))) return Number(value);
  return value;
}

/** Compact MCP JSON: YYYY-MM-DD dates, omit nulls, numeric columns as numbers. */
export function compactMcp(value: unknown, key?: string): unknown {
  if (value == null) return undefined;
  if (value instanceof Date) return storedKey(value);
  if (Array.isArray(value)) {
    return value.map((item) => compactMcp(item, key)).filter((item) => item !== undefined);
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const next = compactMcp(v, k);
      if (next !== undefined) out[k] = next;
    }
    return out;
  }
  if (typeof value === "string" && key && DATE_KEYS.has(key) && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return storedKey(value);
  }
  if (key && (NUMBER_KEYS.has(key) || key === "set_reps")) return asNumber(value);
  return value;
}
