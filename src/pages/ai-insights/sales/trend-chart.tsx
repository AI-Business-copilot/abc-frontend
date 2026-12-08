import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { Trend } from "@/api/sales-results";
import { METRIC_LABELS, niceTicks, trendRows, type TrendMetric, type TrendRow } from "./chart-data";
import { axisMoney } from "./format";

const formatValue = (metric: TrendMetric, value: number) =>
  metric === "unitsSold" ? value.toLocaleString("vi-VN") : `${value.toLocaleString("vi-VN", { maximumFractionDigits: 0 })} ₫`;
const day = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const span = (from: string, to: string) => (from === to ? day(from) : `${day(from)}–${day(to)}`);

function TrendTooltip({ active, payload, metric }: { active?: boolean; payload?: Array<{ payload: TrendRow }>; metric: TrendMetric }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  const now = row.current ?? row.currentDashed;
  return (
    <div className="sl-tooltip">
      <p><i className="sl-swatch now" /> <strong>Kỳ này · {span(row.currentFrom, row.currentTo)}</strong></p>
      <p className="sl-tooltip-value">{now === null ? "—" : formatValue(metric, now)}{row.partial ? " (chưa kết thúc)" : ""}</p>
      <p><i className="sl-swatch before" /> <strong>Kỳ trước · {span(row.previousFrom, row.previousTo)}</strong></p>
      <p className="sl-tooltip-value">{formatValue(metric, row.previous)}</p>
      {metric !== "unitsSold" && now !== null && now < 0 && <p className="sl-tooltip-note">Âm vì có hoàn tiền hoặc chi phí lớn hơn doanh thu trong khoảng này.</p>}
    </div>
  );
}

/** Current period against the previous one, lined up by "day 1, day 2, …" so each point has a direct comparison. */
export function TrendChart({ trend, metric }: { trend: Trend; metric: TrendMetric }) {
  const rows = trendRows(trend, metric);
  if (!rows.length) return null;
  const sum = (key: "current" | "previous") => rows.reduce((total, row) => total + (key === "current" ? row.current ?? row.currentDashed ?? 0 : row.previous), 0);
  const label = `Biểu đồ ${METRIC_LABELS[metric].toLocaleLowerCase("vi")} theo ${trend.granularity === "week" ? "tuần" : "ngày"}: kỳ này tổng ${formatValue(metric, sum("current"))}, kỳ trước tổng ${formatValue(metric, sum("previous"))}.`;
  const dots = rows.length <= 31;
  const ticks = niceTicks(rows.flatMap((row) => [row.previous, row.current ?? row.previous, row.currentDashed ?? row.previous]));
  return (
    <div aria-label={label} className="sl-chart-frame" role="img">
      <ResponsiveContainer height={300} initialDimension={{ width: 760, height: 300 }} width="100%">
        <LineChart accessibilityLayer={false} data={rows} margin={{ top: 12, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
          <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="label" interval={Math.max(0, Math.ceil(rows.length / 8) - 1)} tick={{ fill: "#5f6b7a", fontSize: 11 }} tickLine={false} />
          <YAxis axisLine={false} domain={[ticks[0], ticks[ticks.length - 1]]} tick={{ fill: "#5f6b7a", fontSize: 11 }} tickFormatter={(value: number) => (metric === "unitsSold" ? value.toLocaleString("vi-VN") : axisMoney(value))} tickLine={false} ticks={ticks} width={56} />
          <Tooltip content={<TrendTooltip metric={metric} />} isAnimationActive={false} />
          {metric !== "unitsSold" && <ReferenceLine stroke="#94a3b8" y={0} />}
          <Line dataKey="previous" dot={false} isAnimationActive={false} name="Kỳ trước" stroke="#94a3b8" strokeDasharray="5 4" strokeWidth={2} type="monotone" />
          <Line connectNulls dataKey="current" dot={dots ? { r: 2.5, fill: "#2563eb" } : false} isAnimationActive={false} name="Kỳ này" stroke="#2563eb" strokeWidth={2.5} type="monotone" />
          <Line connectNulls dataKey="currentDashed" dot={false} isAnimationActive={false} legendType="none" stroke="#2563eb" strokeDasharray="2 4" strokeWidth={2.5} type="monotone" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
