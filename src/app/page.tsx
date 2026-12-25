import { PageHead } from "./components/PageHead";
import Link from "next/link";
import { muscleUpContext, muscleUpLadder, recentCalendar, roadmapAchieved } from "../lib/progress";
import { plansAroundToday } from "../lib/plans";
import { GOAL } from "../lib/roadmap";
import { daysUntil } from "../lib/countdown";
import { fmtDay } from "../lib/date-format";
import { LadderChart } from "./components/LadderChart";
import { LocalDay } from "./components/LocalDay";
import { Roadmap } from "./components/Roadmap";
import { TodayCard } from "./components/TodayCard";
import { WorkoutCalendar } from "./components/WorkoutCalendar";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [ladderRaw, calendarRows, muCtx, achieved, plans] = await Promise.all([
    muscleUpLadder(), recentCalendar(), muscleUpContext(), roadmapAchieved(), plansAroundToday(),
  ]);

  const ladder = (ladderRaw as Array<{ date: unknown; load_value: number | null; load_type: string; metric_value: number }>)
    // Bodyweight is stored without a load. It is the goal, so it plots at 0.
    .filter((r) => r.load_value != null || (r.load_type === "bodyweight" && Number(r.metric_value) > 0))
    .map((r) => ({
      t: new Date(r.date as string).getTime(),
      label: fmtDay(r.date as string),
      kg: Number(r.load_value ?? 0),
      reps: Number(r.metric_value),
    }))
    // Within a day the least assisted set comes last, so it is the one shown.
    .sort((a, b) => a.t - b.t || a.kg - b.kg);
  const last = ladder.length ? ladder[ladder.length - 1] : null;
  const days = daysUntil(new Date(`${GOAL}T00:00:00Z`));

  return (
    <main className="page">
      <PageHead brand title="Muscle-up project"><LocalDay /></PageHead>

      <section className="card">
        <h2>Muscle-up</h2>
        <div className="stats">
          {last && (
            <div>
              <strong>{last.kg === 0 ? "No assist" : `${last.kg > 0 ? "+" : ""}${Math.abs(last.kg)} kg`}</strong>
              <span className="dim">
                {last.kg < 0 ? "of assist, for " : last.kg > 0 ? "added, for " : "for "}
                {last.reps} {last.reps === 1 ? "rep" : "reps"}
              </span>
            </div>
          )}
          <div>
            <strong>{days > 0 ? `${days} ${days === 1 ? "day" : "days"}` : days === 0 ? "Today" : fmtDay(GOAL)}</strong>
            <span className="dim">{days > 0 ? `to goal, ${fmtDay(GOAL)}` : days === 0 ? "is goal day" : "goal date, now past"}</span>
          </div>
        </div>
        <LadderChart data={ladder} />
        {/* The number only moves when a muscle-up is logged, so say how old it is. */}
        {last && (
          <p className="dim stat-meta">
            As of {fmtDay(muCtx.last_date as string)}
            {muCtx.upper_since > 0 && `, ${muCtx.upper_since} upper session${muCtx.upper_since === 1 ? "" : "s"} since`}
          </p>
        )}
      </section>

      <section className="card"><Roadmap achieved={achieved} /></section>

      <TodayCard plans={plans} sessions={calendarRows} />

      <Link href="/sessions" className="card"><WorkoutCalendar rows={calendarRows} /></Link>
    </main>
  );
}
