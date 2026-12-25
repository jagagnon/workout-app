"use client";

import Link from "next/link";
import { storedKey } from "../../lib/calendar-date";
import { fmtDay } from "../../lib/date-format";
import { useLocalCalendarDate } from "./useLocalCalendarDate";
import type { CalendarRow } from "./WorkoutCalendar";

type Plan = { date: unknown; region: string; stimulus: string | null };

const name = (region: string | null, type: string | null) =>
  [region === "U" ? "Upper" : region === "L" ? "Lower" : "Session", type].filter(Boolean).join(", ");

export function TodayCard({ plans, sessions }: { plans: Plan[]; sessions: CalendarRow[] }) {
  const today = useLocalCalendarDate();
  if (!today) return <section className="card today-card" aria-busy />;

  const done = sessions.filter((s) => storedKey(s.date) === today);
  // With an upper and a lower planned, the one not logged yet is the one to start.
  const todo = plans.find((p) => storedKey(p.date) === today && !done.some((d) => d.region === p.region));
  const last = sessions[sessions.length - 1];

  if (todo) {
    return (
      <section className="card today-card">
        <h2>Today: {name(todo.region, todo.stimulus)}</h2>
        <Link className="button" href={`/log?date=${today}&region=${todo.region}`}>Start session</Link>
      </section>
    );
  }
  if (done.length) {
    return (
      <section className="card today-card">
        {done.map((d) => (
          <div className="card-head" key={d.region}>
            <h2>Today: {name(d.region, d.type)}</h2>
            <span className="dim">Logged{d.rpe != null && `, RPE ${d.rpe}`}</span>
          </div>
        ))}
        <Link className="button quiet" href="/sessions">See session</Link>
      </section>
    );
  }
  return (
    <section className="card today-card">
      <div>
        <h2>Nothing planned today</h2>
        {last && <p className="dim">Last session: {name(last.region, last.type)}, {fmtDay(storedKey(last.date))}</p>}
      </div>
      <Link className="button quiet" href={`/log?date=${today}`}>Log a session anyway</Link>
    </section>
  );
}
