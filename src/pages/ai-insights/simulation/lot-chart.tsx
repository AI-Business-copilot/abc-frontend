import { CartesianGrid, Legend, Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const COLORS = ["#1d4ed8", "#ea580c", "#15803d"];
const fmt = (value: number) => `${Math.round(value).toLocaleString("vi-VN")} ₫`;

export interface LotChartSeries { key: string; label: string; points: Array<{ discount: number; profit: number }> }
export interface LotChartMark { seriesKey: string; discount: number; profit: number }

/** Profit or loss of the lot at each discount, one line per start day. `baseline` is doing nothing (the line to beat); `atZero` is no discount in the promotion phase, then handling. */
export function LotProfitChart({ series, baseline, atZero, mark, ariaLabel }: { series: LotChartSeries[]; baseline: number; atZero: number; mark: LotChartMark | null; ariaLabel: string }) {
  const discounts = [...new Set([0, ...series.flatMap((line) => line.points.map((point) => point.discount))])].sort((a, b) => a - b);
  const data = discounts.map((discount) => ({
    discount,
    ...Object.fromEntries(series.map((line) => [line.key, discount === 0 ? atZero : line.points.find((point) => point.discount === discount)?.profit ?? null])),
  }));
  return (
    <figure className="td-chart">
      <div aria-label={ariaLabel} className="td-chart-frame" role="img">
        <ResponsiveContainer height={300} initialDimension={{ width: 760, height: 300 }} width="100%">
          <LineChart accessibilityLayer={false} data={data} margin={{ top: 24, right: 20, bottom: 8, left: 8 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
            <XAxis dataKey="discount" tick={{ fill: "#64748b", fontSize: 11 }} tickFormatter={(value: number) => (value === 0 ? "Không giảm" : `${value}%`)} tickLine={false} />
            <YAxis tick={{ fill: "#64748b", fontSize: 11 }} tickFormatter={(value: number) => `${Math.round(value / 1000).toLocaleString("vi-VN")}k`} tickLine={false} width={64} />
            <Tooltip formatter={(value) => fmt(Number(value))} labelFormatter={(label) => (Number(label) === 0 ? "Không giảm giá" : `Giảm ${label}%`)} isAnimationActive={false} />
            <Legend verticalAlign="bottom" />
            <ReferenceLine label={{ value: "Nếu không làm gì", position: "insideTopLeft", fill: "#64748b", fontSize: 11 }} stroke="#94a3b8" strokeDasharray="5 4" y={baseline} />
            {series.map((line, index) => (
              <Line connectNulls dataKey={line.key} dot={{ r: 3 }} isAnimationActive={false} key={line.key} name={line.label} stroke={COLORS[index % COLORS.length]} strokeWidth={2.5} type="monotone" />
            ))}
            {mark && <ReferenceDot fill="#dc2626" ifOverflow="visible" label={{ value: "Gợi ý", position: "top", fill: "#b91c1c", fontSize: 11, fontWeight: 700 }} r={6} stroke="#fff" x={mark.discount} y={mark.profit} />}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
