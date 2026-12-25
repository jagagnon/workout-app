"use client";

import { storedKey } from "../../lib/calendar-date";
import { fmtDayWeekday } from "../../lib/date-format";
import { useLocalCalendarDate } from "./useLocalCalendarDate";

const WEEKS = 3;
const DOW_LABELS = ["M", "T", "W", "T", "F", "S", "S"];

export type CalendarRow = { date: unknown; region: string | null; type: string | null; rpe: number | null };

function utcDateFromKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function addDays(d: Date, n: number): Date {
  const copy = new Date(d);
  copy.setUTCDate(copy.getUTCDate() + n);
  return copy;
}

function mondayOf(d: Date): Date {
  const day = d.getUTCDay(); // 0 = Sun .. 6 = Sat
  return addDays(d, day === 0 ? -6 : 1 - day);
}

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

const fmtTip = { format: (d: Date) => fmtDayWeekday(d) };

// The cell is filled by what was trained, so the fill has to collapse a day's
// sessions into one state. `unique (date, region)` means at most one upper and
// one lower, which is why "both" is a single case and not a list.
function dayClass(d: { sessions: Array<{ region: string | null }>; isFuture: boolean; isToday: boolean }): string {
  const parts: string[] = [];
  const upper = d.sessions.some((s) => s.region === "U");
  const lower = d.sessions.some((s) => s.region === "L");
  if (upper && lower) parts.push("both");
  else if (upper) parts.push("u");
  else if (lower) parts.push("l");
  else if (d.sessions.length > 0) parts.push("on");
  if (d.isFuture) parts.push("future");
  if (d.isToday) parts.push("today");
  return parts.length ? ` ${parts.join(" ")}` : "";
}

export function WorkoutCalendar({ rows }: { rows: CalendarRow[] }) {
  // Null until the browser zone is known, so the server HTML doesn't highlight
  // the UTC day and then disagree with hydration.
  const todayKey = useLocalCalendarDate();
  if (!todayKey) return <h2>Last {WEEKS} weeks</h2>;

  const today = utcDateFromKey(todayKey);
  const firstMonday = addDays(mondayOf(today), -(WEEKS - 1) * 7);

  const byDay = new Map<string, Array<{ region: string | null; type: string | null; rpe: number | null }>>();
  for (const r of rows) {
    const key = storedKey(r.date);
    const list = byDay.get(key) ?? [];
    list.push({ region: r.region, type: r.type, rpe: r.rpe });
    byDay.set(key, list);
  }

  const days = Array.from({ length: WEEKS }, (_, w) => {
    const weekStart = addDays(firstMonday, w * 7);
    const days = Array.from({ length: 7 }, (_, d) => {
      const date = addDays(weekStart, d);
      const key = isoDay(date);
      return { date, key, sessions: byDay.get(key) ?? [], isFuture: key > todayKey, isToday: key === todayKey };
    });
    return days;
  }).flat();
  const total = days.reduce((n, d) => n + d.sessions.length, 0);

  return (
    <>
      <div className="card-head">
        <h2>Last {WEEKS} weeks</h2>
        <span className="dim">{total} {total === 1 ? "session" : "sessions"}</span>
      </div>
      <div className="cal">
        {DOW_LABELS.map((l, i) => <span className="cal-dow" key={i}>{l}</span>)}
        {days.map((d) => (
          <div className={`cal-day${dayClass(d)}`} key={d.key}>
            {d.date.getUTCDate()}
            {d.sessions.length > 0 && (
              <div className="cal-tip">
                {d.sessions.map((s, j) => (
                  <div key={j}>
                    {fmtTip.format(d.date)}
                    {" · "}{s.region === "U" ? "Upper" : s.region === "L" ? "Lower" : "—"}
                    {s.type && ` · ${s.type}`}
                    {s.rpe != null && ` · RPE ${s.rpe}`}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="cal-key dim"><span><i className="u" />Upper</span><span><i className="l" />Lower</span></div>
    </>
  );
}
