import { Area, CartesianGrid, ComposedChart, ReferenceArea, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { MilestoneStrip } from "./milestones";
import { shortDay } from "./stock-chart-data";
import type { ExcessChartModel, ExcessRow } from "./excess-chart-data";

const AMBER = "#b45309";
const weekday = (day: string) => new Intl.DateTimeFormat("vi-VN", { weekday: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

function ExcessTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: ExcessRow }> }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className="td-tooltip">
      <strong>{weekday(row.day)}, {shortDay(row.day)}</strong>
      <p><i className="td-swatch stock" /> Tồn dự kiến cuối ngày: <b>{fmt(row.stock)}</b></p>
      {row.arrivals.map((arrival) => <p className="td-tooltip-marker" key={arrival} style={{ color: AMBER }}>● Hàng về: {arrival}</p>)}
    </div>
  );
}

/** How the stock of an alert about excess stock would shrink if sales go on as lately: the part above the reasonable level is shaded, with the dates that matter above. */
export function ExcessChart({ model }: { model: ExcessChartModel }) {
  const { rows, markers, targetQty, targetMark, excessNow, peak } = model;
  const label = `Biểu đồ tồn kho dự kiến nếu bán đều. ${model.keyDates.join(" ")}`;
  return (
    <figure className="td-chart">
      <MilestoneStrip items={model.milestones} />
      <div aria-label={label} className="td-chart-frame" role="img">
        <ResponsiveContainer height={300} initialDimension={{ width: 760, height: 300 }} width="100%">
          <ComposedChart accessibilityLayer={false} data={rows} margin={{ top: 28, right: 24, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            {targetQty !== null && peak > targetQty && (
              <ReferenceArea
                fill="#fef3c7" fillOpacity={0.9} ifOverflow="visible"
                label={excessNow ? { value: `Phần dư ~${fmt(excessNow)}`, position: "insideTopLeft", fill: "#92400e", fontSize: 11, fontWeight: 700 } : undefined}
                y1={targetQty} y2={peak}
              />
            )}
            <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="label" interval={Math.max(0, Math.floor(rows.length / 8) - 1)} tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} />
            <YAxis allowDecimals={false} axisLine={false} domain={[0, "auto"]} tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} width={40} />
            <Tooltip content={<ExcessTooltip />} cursor={{ stroke: "#94a3b8", strokeDasharray: "3 3" }} isAnimationActive={false} />
            {targetQty !== null && <ReferenceLine label={{ value: `Mức hợp lý ~${fmt(targetQty)}`, position: "insideBottomRight", fill: "#166534", fontSize: 11, fontWeight: 650 }} stroke="#16a34a" strokeDasharray="6 4" y={targetQty} />}
            <Area dataKey="stock" dot={false} fill="#bfdbfe" fillOpacity={0.6} isAnimationActive={false} name="Tồn dự kiến" stroke="#1d4ed8" strokeWidth={2.5} type="linear" />
            {markers.map((marker) => <ReferenceLine key={`${marker.key}-${marker.label}`} stroke={AMBER} strokeDasharray="4 3" strokeWidth={1.5} x={marker.key} />)}
            {targetMark && <ReferenceDot fill="#16a34a" ifOverflow="visible" label={{ value: targetMark.key, position: "top", fill: "#166534", fontSize: 11, fontWeight: 700 }} r={5} stroke="#fff" x={targetMark.key} y={targetMark.stock} />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="td-chart-legend">
        <span><i className="td-swatch stock" /> Tồn dự kiến cuối mỗi ngày</span>
        {targetQty !== null && <span><i className="td-swatch safety" /> Mức hợp lý</span>}
        {targetQty !== null && peak > targetQty && <span><i className="td-swatch excess" /> Phần dư</span>}
      </figcaption>
      {model.paceGoal && <p className="td-chart-caption">{model.paceGoal}</p>}
    </figure>
  );
}
