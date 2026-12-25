import { matchExercise, type ExerciseRow } from "./exercises";
import type { PlanItem } from "./types";

export type LogRegistryRow = ExerciseRow & { accessory: boolean };

function prefaceLine(item: PlanItem): string {
  const bits = [item.exercise];
  if (item.sets != null && item.reps) bits.push(`${item.sets}×${item.reps}`);
  else if (item.reps) bits.push(String(item.reps));
  if (item.load_value != null) bits.push(`${item.load_value}kg`);
  return bits.filter(Boolean).join(" ");
}

/**
 * Split a plan into /log cards and the read-only A-block preface.
 * W is never a card. An A* slot stays a card when it resolves to a tracked
 * (non-accessory) lift; accessory and unmatched plyo drop to the preface.
 * Cards and preface come from the same pass, so a lift cannot appear in both.
 */
export function splitPlanForLog(
  raw: PlanItem[],
  registry: LogRegistryRow[],
): { cards: PlanItem[]; plyo: string[] } {
  const accessory = new Set(registry.filter((r) => r.accessory).map((r) => r.canonical_name));
  const cards: PlanItem[] = [];
  const plyo: string[] = [];

  for (const item of raw) {
    const block = item.block?.toUpperCase() ?? "";
    if (block === "W") continue;

    const m = matchExercise(item.exercise, registry);
    const resolved: PlanItem = m.canonical_name
      ? { ...item, exercise: m.canonical_name }
      : { ...item, exercise: "", cue: item.cue ?? `couldn't match "${item.exercise}"` };

    if (block === "A") {
      const tracked = m.canonical_name != null && !accessory.has(m.canonical_name);
      if (tracked) cards.push(resolved);
      else plyo.push(prefaceLine(item));
      continue;
    }
    cards.push(resolved);
  }

  return { cards, plyo };
}
