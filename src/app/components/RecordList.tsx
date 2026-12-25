"use client";
import { Fragment, useState } from "react";
import Link from "next/link";
import { Sparkline } from "./Sparkline";
import { clusterByFamily } from "../../lib/family-groups";
import { doneUnassisted } from "../../lib/unassisted";
import { fmtDay } from "../../lib/date-format";

type HistoryPoint = {
  date: string; load_type: string; load_value: number | null;
  metric_value: number; metric_type: string;
};

type PrRow = {
  exercise_id: number;
  canonical_name: string;
  is_key: boolean;
  family: string | null;
  max_added_load: number | null;
  min_assist_load: number | null;
  max_metric: number | null;
  history: HistoryPoint[];
};

type Bucket = "assisted" | "added" | "reps" | "hold" | "distance";

// Holds are measured in seconds and reps in reps, so each section names its unit.
const SECTIONS: Record<Bucket, { title: string; caption: string; fmt: (v: number) => string }> = {
  assisted: { title: "Assisted", caption: "kg of assist", fmt: (v) => (v === 0 ? "none" : `${Math.abs(v)}`) },
  added: { title: "Loaded", caption: "kg added", fmt: (v) => `${v > 0 ? "+" : ""}${v}` },
  reps: { title: "Bodyweight", caption: "reps", fmt: (v) => `${v}` },
  hold: { title: "Holds", caption: "seconds", fmt: (v) => `${v}` },
  distance: { title: "Carries", caption: "metres", fmt: (v) => `${v}` },
};
const ORDER: Bucket[] = ["assisted", "added", "reps", "hold", "distance"];

function dominant<T>(items: T[], of: (t: T) => string): string | null {
  const counts = new Map<string, number>();
  for (const i of items) {
    const k = of(i);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  let best: { k: string; n: number } | null = null;
  for (const [k, n] of counts) if (!best || n > best.n) best = { k, n };
  return best?.k ?? null;
}

// An exercise's logged mode isn't fixed — Julien sometimes adds weight to a lift he
// otherwise tracks bodyweight-only (or vice versa). Classify by whichever mode
// dominates the history (ties broken by the most recent session), not just the
// first-ever entry, so one early outlier session can't lock the wrong axis in.
function decideBucket(history: HistoryPoint[]): Bucket {
  if (history.some((h) => h.load_type === "assisted")) return "assisted";
  const addedCount = history.filter((h) => h.load_type === "added" || h.load_type === "external").length;
  const bwCount = history.filter((h) => h.load_type === "bodyweight").length;

  let loaded: boolean;
  if (addedCount === 0) loaded = false;
  else if (bwCount === 0) loaded = true;
  else if (addedCount !== bwCount) loaded = addedCount > bwCount;
  else {
    const lastType = history[history.length - 1].load_type;
    loaded = lastType === "added" || lastType === "external";
  }
  if (loaded) return "added";

  // Unloaded work is ranked by its metric, so the metric's unit picks the section.
  const metric = dominant(history, (h) => h.metric_type);
  return metric === "seconds" ? "hold" : metric === "meters" ? "distance" : "reps";
}

// A session logged bodyweight-only inside an added/assisted-mode lift is a real data
// point (0kg added, or full-bodyweight/zero-assist that day) — plot it, don't drop it.
function valueFor(point: HistoryPoint, bucket: Bucket): number | null {
  if (bucket === "reps" || bucket === "hold" || bucket === "distance") return Number(point.metric_value);
  if (point.load_type === "bodyweight") return 0;
  return point.load_value == null ? null : Number(point.load_value);
}

function currentFor(row: PrRow, bucket: Bucket, start: number): number {
  if (bucket === "assisted" && doneUnassisted(row.history)) return 0;
  if (bucket === "assisted") return row.min_assist_load == null ? start : Number(row.min_assist_load);
  if (bucket === "added") return row.max_added_load == null ? start : Number(row.max_added_load);
  return row.max_metric == null ? start : Number(row.max_metric);
}

// Which sections are open, kept while the app stays loaded. Coming back from an
// exercise rebuilds this list, and a list that came back collapsed would be too
// short to hold the scroll position. Only ever written in the browser.
let lastOpen: Bucket[] = [];

const fmtDate = (d: string) => fmtDay(d);

function RecordRow({ row, bucket, start, current, fmt }: {
  row: PrRow; bucket: Bucket; start: number; current: number; fmt: (v: number) => string;
}) {
  const spark = row.history
    .map((h) => ({ t: new Date(h.date).getTime(), label: fmtDate(h.date), v: valueFor(h, bucket) }))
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
        {spark.length > 1 ? <Sparkline data={spark} fmt={fmt} /> : <div className="pr-spark-flat" />}
      </div>
      <span className="pr-from">{start === current ? "" : `${fmt(start)} →`}</span>
      <b className="pr-best">{fmt(current)}</b>
    </div>
  );
}

export function RecordList({ rows }: { rows: PrRow[] }) {
  const [open] = useState(lastOpen);
  if (!rows.length) return <div className="card empty">No records yet — log a session to start tracking.</div>;

  // rows arrive key-lifts-first from the query; Map preserves that within each section.
  const grouped = new Map<Bucket, Array<{ row: PrRow; start: number; current: number }>>();
  for (const row of rows) {
    const bucket = decideBucket(row.history);
    const start = valueFor(row.history[0], bucket) ?? 0;
    const current = currentFor(row, bucket, start);
    if (!grouped.has(bucket)) grouped.set(bucket, []);
    grouped.get(bucket)!.push({ row, start, current });
  }

  const sections = ORDER.map((bucket) => {
    const items = grouped.get(bucket);
    if (!items?.length) return null;
    // Cluster same-family exercises together (e.g. all row variations) instead of
    // straight alphabetical, so the parent movement and its variants read as a group.
    const clustered = clusterByFamily(
      items.map((it) => ({ ...it, canonical_name: it.row.canonical_name, family: it.row.family, is_key: it.row.is_key })),
    );
    return { bucket, ...SECTIONS[bucket], clustered };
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
            <span className="dim pr-section-caption">{s.clustered.length} {s.clustered.length === 1 ? "lift" : "lifts"}, {s.caption}</span>
          </summary>
          {s.clustered.map(({ item: { row, start, current }, familyHeader }) => (
            <Fragment key={row.exercise_id}>
              {familyHeader && <div className="pr-family-title">{familyHeader}</div>}
              <RecordRow
                row={row}
                bucket={s.bucket}
                start={start}
                current={current}
                fmt={s.fmt}
              />
            </Fragment>
          ))}
        </details>
      ))}
    </>
  );
}
