import type { LoadType } from "./types";

/** Assisted 0 is the band dropped; empty added/external kg is unloaded. Both store as bodyweight. */
export function normalizeLoad(
  loadType: LoadType,
  value: number | null | undefined,
): { load_type: LoadType; load_value: number | null } {
  if (loadType === "assisted" && value != null && Number(value) === 0) {
    return { load_type: "bodyweight", load_value: null };
  }
  if ((loadType === "added" || loadType === "external") && value == null) {
    return { load_type: "bodyweight", load_value: null };
  }
  return { load_type: loadType, load_value: value ?? null };
}

export function formatLoad(
  loadType: LoadType,
  value: number | null | undefined,
  unit = "kg",
): string {
  // The sign is always explicit: +5kg is load carried, -25kg is assistance.
  // It does not depend on `added` vs `external` — that distinction is not applied
  // consistently in the data and nothing downstream reads it.
  // Zero is unloaded, same as a missing value.
  let base: string;
  if (loadType === "bodyweight" || value == null || Number(value) === 0) base = "BW";
  else base = `${value > 0 ? "+" : ""}${value}${unit}`;
  return base;
}
