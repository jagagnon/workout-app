import Link from "next/link";
import { sql } from "../../db/client";
import { chooseLogPlan, plansForDate } from "../../lib/plans";
import { parsePlanBody, extractPreface } from "../../lib/plan-body";
import { matchExercise, type ExerciseRow } from "../../lib/exercises";
import { recentPerExercise } from "../../lib/progress";
import { isCalendarDate } from "../../lib/calendar-date";
import { fmtDay } from "../../lib/date-format";
import { UPPER_WARMUP } from "../../lib/warmup";
import { LogForm, type RegistryRow } from "./LogForm";
import { LocalDateGate } from "./LocalDateGate";
import type { PlanItem } from "../../lib/types";

export const dynamic = "force-dynamic";

// The form's exercise dropdown is keyed on canonical names, so a prescribed lift
// has to be resolved before it can be pre-selected. A fuzzy hit is pre-selected
// too — it shows as a canonical name in the dropdown, so a wrong guess is visible
// and one tap away from being corrected, unlike a fuzzy write.
function resolveNames(items: PlanItem[], registry: ExerciseRow[]): PlanItem[] {
  return items.map((i) => {
    const m = matchExercise(i.exercise, registry);
    return m.canonical_name ? { ...i, exercise: m.canonical_name } : { ...i, exercise: "" , cue: i.cue ?? `couldn't match "${i.exercise}"` };
  });
}

export default async function LogPage({
  searchParams,
}: { searchParams: Promise<{ date?: string; region?: string }> }) {
  const params = await searchParams;
  // No calendar date yet — the browser fills in its own local day. Never guess
  // from the server clock (UTC on Vercel) or from Europe/Zurich.
  if (!isCalendarDate(params.date)) return <LocalDateGate />;
  const date = params.date;
  const requested = params.region === "U" || params.region === "L" ? params.region : undefined;

  const [plans, loggedRows, registry] = await Promise.all([
    plansForDate(date),
    sql`select region from session where date = ${date}` as unknown as Promise<Array<{ region: string | null }>>,
    sql`
      select id, canonical_name, aliases, family, default_load_type, primary_metric, region, accessory
      from exercise order by canonical_name
    ` as unknown as Promise<Array<RegistryRow & { aliases: string[] }>>,
  ]);

  const logged = loggedRows
    .map((r) => r.region)
    .filter((r): r is "U" | "L" => r === "U" || r === "L");
  const { plan, region } = chooseLogPlan(plans, requested, logged);
  const planRegions = (["U", "L"] as const).filter((r) => plans.some((p) => p.region === r));

  // plan.items is the structured prescription when the generator sent one;
  // otherwise parse the body block every existing plan already has.
  const raw = plan?.items?.length ? plan.items : parsePlanBody(plan?.body);
  // W (warm-up) and A (plyo) stay in the stored plan — the prescription is the
  // prescription — but neither is something to log: their movements are mostly
  // not canonical exercises, so they arrived as empty "pick a lift" cards. They
  // render as the text preface below instead.
  const items = resolveNames(
    raw.filter((i) => !["W", "A"].includes(i.block?.toUpperCase() ?? "")),
    registry,
  );
  const preface = extractPreface(plan?.body);
  // Upper plans never carry a W line — the warm-up is the fixed routine, not
  // generated — so fall back to it whenever the plan is Upper.
  if (plan?.region === "U" && preface.warmup.length === 0) preface.warmup = UPPER_WARMUP;

  // One round-trip for the whole session's history, not one per card.
  const history = await recentPerExercise(items.map((i) => i.exercise).filter(Boolean));

  return (
    <main className="wrap log-page">
      <header className="topbar rise">
        <div>
          <Link href="/" className="back">&larr; Dashboard</Link>
          <div className="kicker">{fmtDay(date)}</div>
          <h1 className="wordmark" style={{ fontSize: "clamp(28px, 6vw, 44px)" }}>Log</h1>
        </div>
      </header>
      {planRegions.length > 1 && (
        <div className="log-seg" style={{ marginBottom: 18 }} role="group" aria-label="Session">
          {planRegions.map((r) => (
            <Link
              key={r}
              href={`/log?date=${date}&region=${r}`}
              className={region === r ? "active" : ""}
              aria-current={region === r ? "page" : undefined}
            >
              {r === "U" ? "Upper" : "Lower"}
            </Link>
          ))}
        </div>
      )}
      {(preface.warmup.length > 0 || preface.plyo.length > 0) && (
        <section className="card rise" style={{ marginBottom: 18 }}>
          {preface.warmup.length > 0 && (
            <>
              <div className="card-title">Warm-up</div>
              <p className="log-plan-body">{preface.warmup.join(" · ")}</p>
            </>
          )}
          {preface.plyo.length > 0 && (
            <>
              <div className="card-title" style={preface.warmup.length ? { marginTop: 14 } : undefined}>
                {plan?.region === "U" ? "Skill" : "Plyo"}
              </div>
              <p className="log-plan-body">{preface.plyo.join(" · ")}</p>
            </>
          )}
        </section>
      )}
      <LogForm
        key={`${date}:${region}`}
        date={date}
        region={region}
        planRegions={planRegions}
        plan={plan}
        items={items}
        registry={registry}
        history={Object.fromEntries(history.map((h) => [h.canonical_name, h.points]))}
      />
    </main>
  );
}
