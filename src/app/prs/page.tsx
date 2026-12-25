import { PageHead } from "../components/PageHead";
import { allExercisePrs, BEST_SET_WINDOW_DAYS, prBoard } from "../../lib/progress";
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
  });

  return (
    <main className="page">
      <PageHead title="Records">{all.length} {all.length === 1 ? "lift" : "lifts"} logged</PageHead>
      <section className="card">
        <h2>Key lifts</h2>
        <PrBoard rows={key} />
      </section>
      <RecordList rows={all} />
    </main>
  );
}
