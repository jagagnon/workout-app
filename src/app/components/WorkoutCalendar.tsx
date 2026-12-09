"use client";

import { fmtDayWeekday } from "../../lib/date-format";
import { useLocalCalendarDate } from "./useLocalCalendarDate";

const WEEKS = 3;
const DOW_LABELS = ["M", "T", "W", "T", "F", "S", "S"];

type CalendarRow = { date: unknown; region: string | null; type: string | null; rpe: number | null };

function utcDateFromKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

// Session dates are calendar keys (a date column, or midnight UTC). Read that
// day back. Do not reinterpret it in the browser's zone.
function storedKey(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const s = String(value);
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  if (m) return m[1];
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toISOString().slice(0, 10);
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
  if (!todayKey) return <div className="cal" />;

  const today = utcDateFromKey(todayKey);
  const firstMonday = addDays(mondayOf(today), -(WEEKS - 1) * 7);

  const byDay = new Map<string, Array<{ region: string | null; type: string | null; rpe: number | null }>>();
  for (const r of rows) {
    const key = storedKey(r.date);
    const list = byDay.get(key) ?? [];
    list.push({ region: r.region, type: r.type, rpe: r.rpe });
    byDay.set(key, list);
  }

  const weekRows = Array.from({ length: WEEKS }, (_, w) => {
    const weekStart = addDays(firstMonday, w * 7);
    const days = Array.from({ length: 7 }, (_, d) => {
      const date = addDays(weekStart, d);
      const key = isoDay(date);
      return { date, key, sessions: byDay.get(key) ?? [], isFuture: key > todayKey, isToday: key === todayKey };
    });
    const count = (region: "U" | "L") =>
      days.reduce((n, d) => n + d.sessions.filter((s) => s.region === region).length, 0);
    return { days, uCount: count("U"), lCount: count("L") };
  });

  return (
    <div className="cal">
      <div className="cal-head">
        <div className="cal-dow">
          {DOW_LABELS.map((l, i) => <span key={i}>{l}</span>)}
        </div>
        <div className="cal-head-spacer" />
      </div>
      {weekRows.map((wk, i) => (
        <div className="cal-week" key={i}>
          <div className="cal-days">
            {wk.days.map((d) => (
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
          <div className="cal-count">U {wk.uCount} · L {wk.lCount}</div>
        </div>
      ))}
    </div>
  );
}
