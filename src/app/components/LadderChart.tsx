"use client";
import {
  LineChart, Line, LabelList, XAxis, YAxis, ReferenceLine, Tooltip, ResponsiveContainer,
} from "recharts";
import { fmtDay } from "../../lib/date-format";

type Pt = { t: number; label: string; kg: number; reps: number };

function assistText(v: number): string {
  return v < 0 ? `${Math.abs(v)} kg assist` : v > 0 ? `+${v} kg added` : "bodyweight";
}

function Tip({ active, payload }: { active?: boolean; payload?: Array<{ payload: Pt }> }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="tip">
      <div className="tip-d">{p.label}</div>
      <div className="tip-v">{p.reps} × {assistText(p.kg)}</div>
    </div>
  );
}

const fmtTick = (t: number) => fmtDay(t);

export function LadderChart({ data }: { data: Pt[] }) {
  if (!data.length) {
    return <div className="empty">No muscle-up sessions logged yet. Log one to start the chart.</div>;
  }
  const vals = data.map((d) => d.kg);
  const min = Math.min(...vals), max = Math.max(0, ...vals);
  const ends = [...new Set([data[0].t, data[data.length - 1].t])];
  return (
    <ResponsiveContainer width="100%" height={170}>
      <LineChart data={data} margin={{ top: 18, right: 0, bottom: 0, left: 0 }}>
        {/* Spaced by real elapsed time: a 17-day layoff must not read like a 2-day turnaround. */}
        <XAxis
          dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]}
          ticks={ends} interval={0} tickFormatter={fmtTick} tick={{ fontSize: 13, fill: "var(--text-dim)" }} tickLine={false} axisLine={false}
          padding={{ left: 24, right: 24 }}
        />
        <YAxis hide domain={[min - (max - min || 10) * 0.3, max]} />
        <ReferenceLine
          y={0} stroke="var(--ref)" strokeDasharray="4 4"
          label={{ value: "Goal: no assist", position: "insideBottomLeft", offset: 4, fill: "var(--ref)", fontSize: 13 }}
        />
        <Tooltip content={<Tip />} cursor={{ stroke: "var(--line-bright)" }} />
        <Line
          type="linear" dataKey="kg" stroke="var(--accent)" strokeWidth={2.5} isAnimationActive={false}
          dot={{ r: 3, fill: "var(--accent)", stroke: "none" }}
          activeDot={{ r: 5, fill: "var(--accent)", stroke: "var(--surface)", strokeWidth: 2 }}
        >
          {/* Only the two ends are labelled; tap a point for its reps. */}
          <LabelList
            dataKey="kg"
            content={({ x, y, index, value }) => {
              if (index !== 0 && index !== data.length - 1) return null;
              // Sit on the side the line isn't on: above when it drops away from this
              // end, below when it climbs. The outline keeps the text
              // readable where the goal line passes close by.
              const other = (d: Pt) => d.kg !== Number(value);
              const next = index === 0 ? data.find(other) : data.findLast(other);
              const above = next != null && next.kg < Number(value);
              return (
                <text
                  x={Number(x)} y={Number(y) + (above ? -10 : 20)} textAnchor="middle" fontSize={13} fontWeight={700}
                  fill="var(--text)" stroke="var(--surface)" strokeWidth={4} paintOrder="stroke"
                >
                  {Math.abs(Number(value))} kg
                </text>
              );
            }}
          />
        </Line>
      </LineChart>
    </ResponsiveContainer>
  );
}
