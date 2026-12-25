import { PageHead } from "../components/PageHead";
import { allExercisePrs, BEST_SET_WINDOW_DAYS, prBoard } from "../../lib/progress";
import { bestSet } from "../../lib/record-rows";
import { bestBodyweight, doneUnassisted } from "../../lib/unassisted";
import { PrBoard } from "../components/PrBoard";
import { RecordList } from "../components/RecordList";

export const dynamic = "force-dynamic";

export default async function RecordsPage() {
  const [board, all] = await Promise.all([prBoard(), allExercisePrs()]);

  // prBoard ranks by load, and bodyweight has none, so an unassisted set never
  // outranks an assisted one there. The generator reads that query, so the
  // correction is made here, for this page.
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - BEST_SET_WINDOW_DAYS);
  since.setUTCHours(0, 0, 0, 0);
  const key = board.map((r) => {
    if (r.min_assist_load == null) return r;
    const history = all.find((a) => a.canonical_name === r.canonical_name)?.history ?? [];
    const reps = Number(r.best_load) < 0 ? bestBodyweight(history, since) : null;
    return {
      ...r,
      ...(doneUnassisted(history) && { min_assist_load: 0 }),
      ...(reps != null && { best_metric: reps, best_load: 0 }),
    };
  }).map((r) => {
    // 90-day best is empty for a lift idle that long. Fall back to the all-time
    // best so Key lifts never shows a dash above a populated group row.
    if (r.best_metric != null) return r;
    const history = all.find((a) => a.canonical_name === r.canonical_name)?.history ?? [];
    if (!history.length) return r;
    const best = bestSet(history);
    return {
      ...r,
      best_metric: best.metric_value,
      best_load: best.load_type === "bodyweight" || best.load_value == null ? 0 : best.load_value,
      best_load_type: best.load_type,
    };
  });

  return (
    <main className="page">
      <PageHead title="Records">{all.length} {all.length === 1 ? "lift" : "lifts"} logged</PageHead>
      <section className="card">
        <h2>Key lifts</h2>
        <p className="dim">Best set in the last 90 days, or the all-time best if the lift has been idle.</p>
        <PrBoard rows={key} />
      </section>
      <RecordList rows={all} />
    </main>
  );
}
