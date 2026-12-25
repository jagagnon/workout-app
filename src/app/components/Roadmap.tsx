import { fmtDay } from "../../lib/date-format";
import { roadmapStatus, type Achieved } from "../../lib/roadmap";

export function Roadmap({ achieved }: { achieved: Achieved }) {
  return (
    <>
      <div className="card-head">
        <h2>Roadmap</h2>
        <span className="dim">Best so far, and next step</span>
      </div>
      {roadmapStatus(achieved).map(({ metric, achieved: best, cleared, next }) => (
        <div className="step" key={metric.key}>
          <div className="card-head">
            <span>{metric.label}</span>
            <span>
              <b>{best ? metric.format(best.value) : "Not logged"}</b>{" "}
              <span className="dim">
                {best ? `${fmtDay(best.date)} · ` : ""}
                {next == null ? "all done" : `next ${metric.format(next)}`}
              </span>
            </span>
          </div>
          <div className="step-bar" role="img" aria-label={`${cleared.filter(Boolean).length} of ${cleared.length} steps done`}>
            {cleared.map((c, i) => <i key={i} className={c ? "on" : ""} />)}
          </div>
        </div>
      ))}
    </>
  );
}
