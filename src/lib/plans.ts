import { sql } from "../db/client";
import { calendarDate } from "./calendar-date";
import { parsePlanBody } from "./plan-body";
import type { PlanItem } from "./types";

export type Region = "U" | "L";
export type Stimulus = "Strength" | "Hypertrophy" | "Volume";

export interface PlanInput {
  date?: string;
  region: Region;
  stimulus?: Stimulus | null;
  body: string;
  items?: PlanItem[] | null;
}
export interface PlanRow {
  date: string;
  region: string;
  stimulus: string | null;
  body: string;
  items: PlanItem[] | null;
  created_at?: string | Date | null;
}

// Headless plan writes (the generator) that omit a date land on the Zurich
// calendar day. /log does not use this — the browser sends its own date.
function todayZurich(): string {
  return calendarDate(new Date(), "Europe/Zurich");
}

export async function logPlan(input: PlanInput): Promise<PlanRow> {
  const date = input.date ?? todayZurich();
  // sql.json() so postgres.js sends real jsonb; its JSONValue type doesn't admit a
  // top-level array, hence the cast.
  let itemsValue: PlanItem[] | null;
  if (input.items != null) {
    itemsValue = input.items;
  } else {
    const existing = await planForDate(date, input.region);
    // Body-only rewrite: keep items only when the body is unchanged. A corrected
    // body with no items would otherwise leave /log rendering the old prescription.
    if (existing && existing.body === input.body) itemsValue = existing.items;
    else {
      const parsed = parsePlanBody(input.body);
      itemsValue = parsed.length ? parsed : null;
    }
  }
  const items = itemsValue == null ? null : sql.json(itemsValue as never);
  const [row] = await sql`
    insert into plan (date, region, stimulus, body, items)
    values (${date}, ${input.region}, ${input.stimulus ?? null}, ${input.body}, ${items}::jsonb)
    on conflict (date, region) do update set
      stimulus = excluded.stimulus, body = excluded.body,
      items = excluded.items
    returning date, region, stimulus, body, items
  `;
  return row as unknown as PlanRow;
}

export async function recentPlans(region: Region, limit = 4): Promise<PlanRow[]> {
  return (await sql`
    select date, region, stimulus, body, items
    from plan
    where region = ${region}
    order by date desc
    limit ${limit}
  `) as unknown as PlanRow[];
}

// One plan for a date. Region omitted → the alphabetically first region
// (L before U) when both exist. /log does not use that fallback; it loads
// every plan for the day and lets the user pick. Callers that want a specific
// session pass region.
export async function planForDate(date: string, region?: Region): Promise<PlanRow | null> {
  const [row] = await sql`
    select date, region, stimulus, body, items
    from plan
    where date = ${date}
    ${region ? sql`and region = ${region}` : sql``}
    order by region
    limit 1
  `;
  return (row as unknown as PlanRow) ?? null;
}

export async function plansForDate(date: string): Promise<PlanRow[]> {
  return (await sql`
    select date, region, stimulus, body, items, created_at
    from plan
    where date = ${date}
    order by created_at desc
  `) as unknown as PlanRow[];
}

// Yesterday to tomorrow, so the browser can pick its own calendar day. Newest
// first, which is the order /log opens them in.
export async function plansAroundToday() {
  return (await sql`
    select date, region, stimulus
    from plan
    where date between current_date - 1 and current_date + 1
    order by created_at desc
  `) as unknown as Array<Pick<PlanRow, "date" | "region" | "stimulus">>;
}

function createdAtMs(value: string | Date | null | undefined): number {
  if (value == null || value === "") return 0;
  const t = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isNaN(t) ? 0 : t;
}

function byRecent<T extends { region: string; created_at?: string | Date | null }>(plans: readonly T[]): T[] {
  return [...plans].sort((a, b) => {
    const dt = createdAtMs(b.created_at) - createdAtMs(a.created_at);
    if (dt !== 0) return dt;
    // Same instant: L before U, matching planForDate's order by region.
    return a.region < b.region ? -1 : a.region > b.region ? 1 : 0;
  });
}

// Which plan /log opens. An explicit ?region= wins, including when that
// region has no plan yet (the form stays empty on the region he asked for).
// One plan wins. When both exist, open the region that has no session logged
// yet; if both or neither are logged, open the most recently written.
export function chooseLogPlan<T extends { region: string; created_at?: string | Date | null }>(
  plans: readonly T[],
  requested: string | undefined,
  loggedRegions: readonly string[],
): { plan: T | null; region: "U" | "L" } {
  const usable = plans.filter(
    (p): p is T & { region: "U" | "L" } => p.region === "U" || p.region === "L",
  );

  if (requested === "U" || requested === "L") {
    return {
      plan: usable.find((p) => p.region === requested) ?? null,
      region: requested,
    };
  }

  if (usable.length === 0) return { plan: null, region: "U" };
  if (usable.length === 1) return { plan: usable[0], region: usable[0].region };

  const pending = usable.filter((p) => !loggedRegions.includes(p.region));
  const pool = pending.length === 1 ? pending : usable;
  const plan = byRecent(pool)[0];
  return { plan, region: plan.region };
}
