"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Sparkline } from "./Sparkline";
import { MOVEMENTS, movementOf, type Movement } from "../../lib/movement";
import { isRetired } from "../../lib/retired";
import { fmtDay } from "../../lib/date-format";
import { bestSet, fmtLoad, fmtMetric, hasProgressed, trendsByLoad, trendValue, type HistoryPoint } from "../../lib/record-rows";

type PrRow = {
  exercise_id: number;
  canonical_name: string;
  is_key: boolean;
  region: string | null;
  history: HistoryPoint[];
};

// Which sections are open, kept while the app stays loaded. Coming back from an
// exercise rebuilds this list, and a list that came back collapsed would be too
// short to hold the scroll position. Only ever written in the browser.
let lastOpen: Movement[] = [];

function RecordRow({ row }: { row: PrRow }) {
  const byLoad = trendsByLoad(row.history);
  const best = bestSet(row.history);
  const spark = row.history
    .map((h) => ({ t: new Date(h.date).getTime(), v: trendValue(h, byLoad) }))
    .filter((d): d is { t: number; v: number } => d.v != null);

  return (
    <div className={`pr-row${row.is_key ? " key" : ""}`}>
      <Link
        href={`/exercise/${encodeURIComponent(row.canonical_name)}`}
        className="pr-name"
      >
        {row.canonical_name}
      </Link>
      <div className="pr-spark">
        {spark.length > 1 ? <Sparkline data={spark} /> : <div className="pr-spark-flat" />}
      </div>
      <span className="pr-best">
        {byLoad && <span className="pr-at">{fmtMetric(best)} @ </span>}
        <b>{byLoad ? fmtLoad(best) : fmtMetric(best)}</b>
      </span>
    </div>
  );
}

export function RecordList({ rows }: { rows: PrRow[] }) {
  const byName = [...rows].sort((a, b) => a.canonical_name.localeCompare(b.canonical_name));
  const lastDate = (r: PrRow) => r.history[r.history.length - 1].date;
  const group = (r: PrRow) => movementOf(r.canonical_name, r.region);
  // A row is for a number that can go up on a lift still in use. The rest are listed
  // under Other by name, tagged with the group they would have been in.
  const hasRow = (r: PrRow) =>
    !isRetired(r.canonical_name) && group(r) !== "other" && (r.is_key || hasProgressed(r.history));
  const tracked = byName.filter(hasRow);
  const other = byName.filter((r) => !hasRow(r));
  const tagOf = (r: PrRow) => MOVEMENTS.find((m) => m.key === group(r))?.tag;
  const sections = MOVEMENTS
    .map((m) => ({ ...m, lifts: tracked.filter((r) => group(r) === m.key) }))
    .filter((s) => s.lifts.length);
  const firstKey = sections[0]?.key;
  const [open, setOpen] = useState<Movement[]>(() => (lastOpen.length ? lastOpen : firstKey ? [firstKey] : []));
  useEffect(() => { lastOpen = open; }, [open]);
  if (!rows.length) return <div className="card empty">No records yet — log a session to start tracking.</div>;

  const toggle = (key: Movement) => {
    setOpen(open.includes(key) ? open.filter((k) => k !== key) : [...open, key]);
  };

  return (
    <>
      {sections.map((s) => (
        <details className="card pr-section" key={s.key} open={open.includes(s.key)}>
          {/* Toggled here rather than by the browser, so a closed section draws no rows. */}
          <summary className="pr-section-head" onClick={(e) => { e.preventDefault(); toggle(s.key); }}>
            <h2>{s.title}</h2>
            <span className="dim pr-section-caption">{s.lifts.length} {s.lifts.length === 1 ? "lift" : "lifts"}, best set</span>
          </summary>
          {open.includes(s.key) && s.lifts.map((row) => <RecordRow key={row.exercise_id} row={row} />)}
        </details>
      ))}
      {other.length > 0 && (
        <details className="card pr-section" open={open.includes("other")}>
          <summary className="pr-section-head" onClick={(e) => { e.preventDefault(); toggle("other"); }}>
            <h2>Other</h2>
            <span className="dim pr-section-caption">{other.length} {other.length === 1 ? "lift" : "lifts"}, last done</span>
          </summary>
          {open.includes("other") && other.map((r) => (
            <div className="pr-other" key={r.exercise_id}>
              <Link href={`/exercise/${encodeURIComponent(r.canonical_name)}`} className="pr-name">{r.canonical_name}</Link>
              {tagOf(r) && <span className="pr-tag">{tagOf(r)}</span>}
              <span className="dim pr-date">{fmtDay(lastDate(r))}</span>
            </div>
          ))}
        </details>
      )}
    </>
  );
}
