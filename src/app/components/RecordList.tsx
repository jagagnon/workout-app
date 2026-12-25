"use client";
import { useState } from "react";
import Link from "next/link";
import { Sparkline } from "./Sparkline";
import { MOVEMENTS, movementOf, type Movement } from "../../lib/movement";
import { fmtLoad, fmtMetric, trendsByLoad, trendValue, type HistoryPoint } from "../../lib/record-rows";
import { fmtDay } from "../../lib/date-format";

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
  const latest = row.history[row.history.length - 1];
  const spark = row.history
    .map((h) => ({ t: new Date(h.date).getTime(), label: fmtDay(h.date), v: trendValue(h, byLoad) }))
    .filter((d): d is { t: number; label: string; v: number } => d.v != null);

  return (
    <div className="pr-row">
      <Link
        href={`/exercise/${encodeURIComponent(row.canonical_name)}`}
        className={`pr-name${row.is_key ? " key" : ""}`}
      >
        {row.canonical_name}
      </Link>
      <div className="pr-spark">
        {spark.length > 1
          ? <Sparkline data={spark} fmt={(v) => (byLoad ? (v === 0 ? "BW" : `${v} kg`) : `${v}`)} />
          : <div className="pr-spark-flat" />}
      </div>
      <span className="pr-latest">
        <b>{fmtMetric(latest)}</b>
        {byLoad && <span className="pr-at"> @ {fmtLoad(latest)}</span>}
      </span>
    </div>
  );
}

export function RecordList({ rows }: { rows: PrRow[] }) {
  const [open] = useState(lastOpen);
  if (!rows.length) return <div className="card empty">No records yet — log a session to start tracking.</div>;

  // Last trained first, so lifts that have dropped out of rotation sink. The sort is
  // stable: on the same day, the query's order (key lifts, then name) stands.
  const lastDate = (r: PrRow) => r.history[r.history.length - 1].date;
  const recent = [...rows].sort((a, b) => lastDate(b).localeCompare(lastDate(a)));
  const sections = MOVEMENTS
    .map((m) => ({ ...m, lifts: recent.filter((r) => movementOf(r.canonical_name, r.region) === m.key) }))
    .filter((s) => s.lifts.length);

  return (
    <>
      {sections.map((s) => (
        <details
          className="card pr-section" key={s.key} open={open.includes(s.key)}
          onToggle={(e) => {
            const rest = lastOpen.filter((k) => k !== s.key);
            lastOpen = e.currentTarget.open ? [...rest, s.key] : rest;
          }}
        >
          <summary className="pr-section-head">
            <h2>{s.title}</h2>
            <span className="dim pr-section-caption">{s.lifts.length} {s.lifts.length === 1 ? "lift" : "lifts"}, latest set</span>
          </summary>
          {s.lifts.map((row) => <RecordRow key={row.exercise_id} row={row} />)}
        </details>
      ))}
    </>
  );
}
