import { useMemo } from "react";
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { shortDay } from "./stock-chart-data";
import type { DeclineChartModel, DeclineRow } from "./decline-chart-data";

const weekday = (day: string) => new Intl.DateTimeFormat("vi-VN", { weekday: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const range = (from: string, to: string) => `${shortDay(from)}–${shortDay(to)}`;

type ChartRow = DeclineRow & { previousAverage: number | null; recentAverage: number | null };

function DeclineTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: ChartRow }> }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className="td-tooltip">
      <strong>{weekday(row.day)}, {shortDay(row.day)}</strong>
      <p><i className={`td-swatch ${row.period === "recent" ? "recent" : "previous"}`} /> {row.period === "recent" ? "Kỳ này" : "Kỳ trước"}: bán <b>{fmt(row.units)}</b></p>
      {row.outOfStock && <p className="td-tooltip-note">Cuối ngày hết hàng</p>}
    </div>
  );
}

/** Sales day by day over the two periods an alert about falling sales compares, with the days without stock and the days at a discount. */
export function DeclineChart({ model }: { model: DeclineChartModel }) {
  const rows = useMemo<ChartRow[]>(() => model.rows.map((row) => ({
    ...row,
    previousAverage: row.period === "previous" ? model.previous.perDay : null,
    recentAverage: row.period === "recent" ? model.recent.perDay : null,
  })), [model]);
  const { previous, recent, periodDays } = model;
  const first = rows[0].label;
  const middleBefore = rows[periodDays - 1].label;
  const middleAfter = rows[periodDays].label;
  const last = rows[rows.length - 1].label;
  const drop = model.dropPct === null ? "" : model.dropPct >= 0 ? `, giảm ${fmt(model.dropPct)}%` : `, tăng ${fmt(Math.abs(model.dropPct))}%`;
  const label = `Biểu đồ số bán từng ngày hai kỳ. Kỳ trước (${range(previous.from, previous.to)}) bán ${fmt(previous.units)}. Kỳ này (${range(recent.from, recent.to)}) bán ${fmt(recent.units)}${drop}.`;

  return (
    <figure className="td-chart">
      <div aria-label={label} className="td-chart-frame" role="img">
        <ResponsiveContainer height={280} initialDimension={{ width: 760, height: 280 }} width="100%">
          <ComposedChart accessibilityLayer={false} data={rows} margin={{ top: 28, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            <ReferenceArea fill="#f1f5f9" fillOpacity={0.9} ifOverflow="visible" label={{ value: "Kỳ trước", position: "insideTop", fill: "#475569", fontSize: 11, fontWeight: 700 }} x1={first} x2={middleBefore} />
            <ReferenceArea fill="#dbeafe" fillOpacity={0.6} ifOverflow="visible" label={{ value: "Kỳ này", position: "insideTop", fill: "#1d4ed8", fontSize: 11, fontWeight: 700 }} x1={middleAfter} x2={last} />
            {model.outOfStockRuns.map((run) => <ReferenceArea fill="#fecaca" fillOpacity={0.85} ifOverflow="visible" key={`${run.from}-${run.to}`} x1={run.from} x2={run.to} />)}
            <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="label" interval={Math.max(0, Math.floor(rows.length / 8) - 1)} tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} />
            <YAxis allowDecimals={false} axisLine={false} domain={[0, "auto"]} tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} width={34} />
            <Tooltip content={<DeclineTooltip />} cursor={{ fill: "#e2e8f0", fillOpacity: 0.5 }} isAnimationActive={false} />
            <ReferenceLine stroke="#94a3b8" strokeDasharray="4 3" x={middleAfter} />
            <Bar dataKey="units" isAnimationActive={false} maxBarSize={16} name="Số bán" radius={[2, 2, 0, 0]}>
              {rows.map((row) => <Cell fill={row.period === "recent" ? "#2563eb" : "#94a3b8"} key={row.day} />)}
            </Bar>
            <Line connectNulls dataKey="previousAverage" dot={false} isAnimationActive={false} name="Trung bình kỳ trước" stroke="#334155" strokeDasharray="6 4" strokeWidth={2} type="linear" />
            <Line connectNulls dataKey="recentAverage" dot={false} isAnimationActive={false} name="Trung bình kỳ này" stroke="#1e3a8a" strokeDasharray="6 4" strokeWidth={2} type="linear" />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="td-chart-legend">
        <span><i className="td-swatch previous" /> Kỳ trước: {fmt(previous.units)} (~{fmt(previous.perDay)}/ngày)</span>
        <span><i className="td-swatch recent" /> Kỳ này: {fmt(recent.units)} (~{fmt(recent.perDay)}/ngày)</span>
        <span><i className="td-swatch average" /> Trung bình mỗi kỳ</span>
        {model.outOfStockRuns.length > 0 && <span><i className="td-swatch shortage" /> Ngày hết hàng</span>}
      </figcaption>
    </figure>
  );
}
