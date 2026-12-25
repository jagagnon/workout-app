import Link from "next/link";

const fmtKg = (v: number) => (v === 0 ? "BW" : `${v}`);

function topLoad(r: Record<string, unknown>): number | null {
  const v = r.max_added_load ?? r.min_assist_load;
  return v == null ? null : Number(v);
}

export function PrBoard({ rows }: { rows: Record<string, unknown>[] }) {
  if (!rows.length) return <div className="empty">No PRs yet — your first logged set sets the bar.</div>;
  return (
    <table className="pr">
      <thead>
        <tr>
          <th>Exercise</th>
          <th>Top load</th>
          <th>Best set</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <td><Link href={`/exercise/${encodeURIComponent(String(r.canonical_name))}`}>{String(r.canonical_name)}</Link></td>
            {/* Only assist takes a sign, a minus, as in the lists below. */}
            <td className={topLoad(r) == null ? "dash" : "add"}>{topLoad(r) == null ? "—" : fmtKg(topLoad(r)!)}</td>
            {/* One real set, not a lifetime high-water mark: the reps and the load
                they were done at travel together, so the row can't imply a set
                that never happened. */}
            <td>
              {r.best_metric == null ? "—" : (
                <>
                  {Number(r.best_metric)}
                  {r.best_load != null && (
                    <span className="pr-at">
                      {" @ "}
                      {fmtKg(Number(r.best_load))}
                    </span>
                  )}
                </>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
