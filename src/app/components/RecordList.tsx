"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Sparkline } from "./Sparkline";
import { MOVEMENTS, movementOf, type Movement } from "../../lib/movement";
import { bestSet, fmtLoad, fmtMetric, trendsByLoad, trendValue, type HistoryPoint } from "../../lib/record-rows";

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
    <div className="pr-row">
      <Link
        href={`/exercise/${encodeURIComponent(row.canonical_name)}`}
        className={`pr-name${row.is_key ? " key" : ""}`}
      >
        {row.canonical_name}
      </Link>
      <div className="pr-spark">
        {spark.length > 1 ? <Sparkline data={spark} /> : <div className="pr-spark-flat" />}
      </div>
      <span className="pr-best">
        <b>{fmtMetric(best)}</b>
        {byLoad && <span className="pr-at"> @ {fmtLoad(best)}</span>}
      </span>
    </div>
  );
}

export function RecordList({ rows }: { rows: PrRow[] }) {
  const [open, setOpen] = useState(lastOpen);
  useEffect(() => { lastOpen = open; }, [open]);
  if (!rows.length) return <div className="card empty">No records yet — log a session to start tracking.</div>;

  const byName = [...rows].sort((a, b) => a.canonical_name.localeCompare(b.canonical_name));
  const toggle = (key: Movement) => {
    setOpen(open.includes(key) ? open.filter((k) => k !== key) : [...open, key]);
  };
  const sections = MOVEMENTS
    .map((m) => ({ ...m, lifts: byName.filter((r) => movementOf(r.canonical_name, r.region) === m.key) }))
    .filter((s) => s.lifts.length);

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
    </>
  );
}
