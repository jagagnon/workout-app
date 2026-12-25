import { PageHead } from "../components/PageHead";
import Link from "next/link";
import { sql } from "../../db/client";
import { chooseLogPlan, plansForDate } from "../../lib/plans";
import { parsePlanBody, extractPreface } from "../../lib/plan-body";
import { splitPlanForLog } from "../../lib/log-split";
import { recentPerExercise } from "../../lib/progress";
import { isCalendarDate } from "../../lib/calendar-date";
import { fmtDayLong } from "../../lib/date-format";
import { UPPER_WARMUP } from "../../lib/warmup";
import { LogForm, type RegistryRow } from "./LogForm";
import { LocalDateGate } from "./LocalDateGate";

export const dynamic = "force-dynamic";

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
    sql`
      select s.region from session s
      where s.date = ${date}
        and exists (select 1 from entry e where e.session_id = s.id)
    ` as unknown as Promise<Array<{ region: string | null }>>,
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
  // W is never logged. A* stays a card when it is a tracked lift (e.g. Soleus
  // raises); accessory and unmatched plyo drop to the preface. Both lists come
  // from the same split, so a card cannot also appear as preface text.
  const { cards: items, plyo } = splitPlanForLog(raw, registry);
  const preface = extractPreface(plan?.body);
  preface.plyo = plyo;
  // Upper plans never carry a W line — the warm-up is the fixed routine, not
  // generated — so fall back to it whenever the plan is Upper.
  if (plan?.region === "U" && preface.warmup.length === 0) preface.warmup = UPPER_WARMUP;
  const alreadyLogged = logged.includes(region);

  // One round-trip for the whole session's history, not one per card.
  const history = await recentPerExercise(items.map((i) => i.exercise).filter(Boolean));

  return (
    <main className="page">
      <PageHead title="Log">
        {[region === "U" ? "Upper" : "Lower", plan?.stimulus, fmtDayLong(date)].filter(Boolean).join(", ")}
      </PageHead>
      {planRegions.length > 1 && (
        <div className="log-seg" role="group" aria-label="Session">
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
      <LogForm
        key={`${date}:${region}`}
        date={date}
        region={region}
        planRegions={planRegions}
        plan={plan}
        items={items}
        prep={[
          { title: "Warm-up", lines: preface.warmup },
          { title: plan?.region === "U" ? "Skill" : "Plyo", lines: preface.plyo },
        ].filter((p) => p.lines.length)}
        registry={registry}
        history={Object.fromEntries(history.map((h) => [h.canonical_name, h.points]))}
        alreadyLogged={alreadyLogged}
      />
    </main>
  );
}
