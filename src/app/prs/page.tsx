import { allExercisePrs, prBoard } from "../../lib/progress";
import { PrBoard } from "../components/PrBoard";
import { RecordList } from "../components/RecordList";

export const dynamic = "force-dynamic";

export default async function RecordsPage() {
  const [key, all] = await Promise.all([prBoard(), allExercisePrs()]);

  return (
    <main className="page">
      <header className="page-head"><h1>Records</h1></header>
      <section className="card">
        <h2>Key lifts</h2>
        <PrBoard rows={key} />
      </section>
      <RecordList rows={all} />
    </main>
  );
}
