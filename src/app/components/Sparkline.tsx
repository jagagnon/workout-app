const W = 72;
const H = 36;
const PAD = 3;

/**
 * A trend line drawn as plain SVG. Records shows dozens at once, and a chart
 * library's worth of work for each kept the previous page on screen after going back.
 */
export function Sparkline({ data }: { data: { t: number; v: number }[] }) {
  const t0 = data[0].t;
  const span = data[data.length - 1].t - t0 || 1;
  const values = data.map((d) => d.v);
  const lo = Math.min(...values);
  const range = Math.max(...values) - lo;
  // Spaced by real elapsed time. A flat history runs through the middle.
  const points = data.map((d) => {
    const x = PAD + ((d.t - t0) / span) * (W - 2 * PAD);
    const y = range ? H - PAD - ((d.v - lo) / range) * (H - 2 * PAD) : H / 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} aria-hidden>
      <polygon points={`${PAD},${H} ${points} ${W - PAD},${H}`} />
      <polyline points={points} />
    </svg>
  );
}
