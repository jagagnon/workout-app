"use client";
import { Fragment, useState } from "react";
import Link from "next/link";
import { Sparkline } from "./Sparkline";
import { clusterByFamily } from "../../lib/family-groups";
import { bucketFor, fmtLoad, fmtMetric, trendsByLoad, trendValue, type Bucket, type HistoryPoint } from "../../lib/record-rows";
import { fmtDay } from "../../lib/date-format";

type PrRow = {
  exercise_id: number;
  canonical_name: string;
  is_key: boolean;
  family: string | null;
  history: HistoryPoint[];
};

const TITLES: Record<Bucket, string> = { added: "Loaded", reps: "Bodyweight", hold: "Holds", distance: "Carries" };
const ORDER: Bucket[] = ["reps", "added", "hold", "distance"];

// Which sections are open, kept while the app stays loaded. Coming back from an
// exercise rebuilds this list, and a list that came back collapsed would be too
// short to hold the scroll position. Only ever written in the browser.
let lastOpen: Bucket[] = [];

function RecordRow({ row, bucket }: { row: PrRow; bucket: Bucket }) {
  const byLoad = trendsByLoad(row.history, bucket);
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

  // rows arrive key-lifts-first from the query; Map preserves that within each section.
  const grouped = new Map<Bucket, PrRow[]>();
  for (const row of rows) {
    const bucket = bucketFor(row.history);
    if (!grouped.has(bucket)) grouped.set(bucket, []);
    grouped.get(bucket)!.push(row);
  }

  const sections = ORDER.map((bucket) => {
    const items = grouped.get(bucket);
    if (!items?.length) return null;
    // Cluster same-family exercises together (e.g. all row variations) instead of
    // straight alphabetical, so the parent movement and its variants read as a group.
    return { bucket, title: TITLES[bucket], clustered: clusterByFamily(items) };
  }).filter((s): s is NonNullable<typeof s> => s != null);

  return (
    <>
      {sections.map((s) => (
        <details
          className="card pr-section" key={s.bucket} open={open.includes(s.bucket)}
          onToggle={(e) => {
            const rest = lastOpen.filter((b) => b !== s.bucket);
            lastOpen = e.currentTarget.open ? [...rest, s.bucket] : rest;
          }}
        >
          <summary className="pr-section-head">
            <h2>{s.title}</h2>
            <span className="dim pr-section-caption">{s.clustered.length} {s.clustered.length === 1 ? "lift" : "lifts"}, latest set</span>
          </summary>
          {s.clustered.map(({ item: row, familyHeader }) => (
            <Fragment key={row.exercise_id}>
              {familyHeader && <div className="pr-family-title">{familyHeader}</div>}
              <RecordRow row={row} bucket={s.bucket} />
            </Fragment>
          ))}
        </details>
      ))}
    </>
  );
}
