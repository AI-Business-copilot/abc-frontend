/** Tiny trend line for a card: no axes, just the shape of the period. */
export function Sparkline({ values, tone = "#2563eb" }: { values: number[]; tone?: string }) {
  if (values.length < 2) return null;
  const width = 96;
  const height = 28;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((value, index) => `${((index / (values.length - 1)) * width).toFixed(1)},${(height - 2 - ((value - min) / span) * (height - 4)).toFixed(1)}`).join(" ");
  return (
    <svg aria-hidden="true" className="sl-spark" height={height} viewBox={`0 0 ${width} ${height}`} width={width}>
      <polyline fill="none" points={points} stroke={tone} strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />
    </svg>
  );
}
