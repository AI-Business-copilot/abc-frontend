import { Area, CartesianGrid, ComposedChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { shortDay } from "./stock-chart-data";
import type { ExcessChartModel, ExcessRow } from "./excess-chart-data";

const TONES = { good: "#16a34a", info: "#475569" } as const;
const weekday = (day: string) => new Intl.DateTimeFormat("vi-VN", { weekday: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

function ExcessTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: ExcessRow }> }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className="td-tooltip">
      <strong>{weekday(row.day)}, {shortDay(row.day)}</strong>
      <p><i className="td-swatch stock" /> Tồn dự kiến cuối ngày: <b>{fmt(row.stock)}</b></p>
      {row.arrivals.map((arrival) => <p className="td-tooltip-marker" key={arrival} style={{ color: TONES.good }}>● Hàng về: {arrival}</p>)}
    </div>
  );
}

/** How the stock of an alert about excess stock would shrink if sales go on as lately, against the reasonable level and the alert threshold. */
export function ExcessChart({ model }: { model: ExcessChartModel }) {
  const { rows, markers, targetQty, thresholdQty, targetDays, thresholdDays } = model;
  const label = `Biểu đồ tồn kho dự kiến nếu bán đều. ${model.keyDates.join(" ")}`;
  return (
    <figure className="td-chart">
      <div aria-label={label} className="td-chart-frame" role="img">
        <ResponsiveContainer height={300} initialDimension={{ width: 760, height: 300 }} width="100%">
          <ComposedChart accessibilityLayer={false} data={rows} margin={{ top: 40, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="label" interval={Math.max(0, Math.floor(rows.length / 8) - 1)} tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} />
            <YAxis allowDecimals={false} axisLine={false} domain={[0, "auto"]} tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} width={40} />
            <Tooltip content={<ExcessTooltip />} cursor={{ stroke: "#94a3b8", strokeDasharray: "3 3" }} isAnimationActive={false} />
            {thresholdQty !== null && thresholdDays !== null && <ReferenceLine label={{ value: `Ngưỡng báo (${fmt(thresholdDays)} ngày bán)`, position: "insideTopRight", fill: "#b91c1c", fontSize: 11 }} stroke="#dc2626" strokeDasharray="6 4" y={thresholdQty} />}
            {targetQty !== null && targetDays !== null && <ReferenceLine label={{ value: `Mức hợp lý (${fmt(targetDays)} ngày bán)`, position: "insideBottomRight", fill: "#92400e", fontSize: 11 }} stroke="#d97706" strokeDasharray="6 4" y={targetQty} />}
            <Area dataKey="stock" dot={false} fill="#bfdbfe" fillOpacity={0.6} isAnimationActive={false} name="Tồn dự kiến" stroke="#1d4ed8" strokeWidth={2.5} type="linear" />
            {markers.map((marker, index) => (
              <ReferenceLine
                key={`${marker.key}-${marker.label}`}
                label={{ value: marker.label, position: "top", fill: TONES[marker.tone], fontSize: 11, fontWeight: 700, dy: index % 2 === 0 ? 0 : -13 }}
                stroke={TONES[marker.tone]}
                strokeDasharray="4 3"
                strokeWidth={1.5}
                x={marker.key}
              />
            ))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ul aria-label="Các mốc ngày" className="td-key-dates">{model.keyDates.map((line) => <li key={line}>{line}</li>)}</ul>
      <figcaption className="td-chart-legend">
        <span><i className="td-swatch stock" /> Tồn dự kiến cuối mỗi ngày</span>
        {targetQty !== null && <span><i className="td-swatch safety" /> Mức hợp lý</span>}
        {thresholdQty !== null && <span><i className="td-swatch threshold" /> Ngưỡng báo</span>}
      </figcaption>
      {model.notes.map((note) => <p className="bd-modal-note" key={note}>{note}</p>)}
    </figure>
  );
}
