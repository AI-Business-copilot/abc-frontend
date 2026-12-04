import { useMemo } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { StockProjectionResult } from "@/api/ai-insights";
import { MilestoneStrip } from "./milestones";
import { NOW_LABEL, buildStockChart, shortDay, type StockRow } from "./stock-chart-data";

const TONES = { bad: "#dc2626", good: "#16a34a", info: "#475569" } as const;
const weekday = (day: string) => new Intl.DateTimeFormat("vi-VN", { weekday: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

function StockTooltip({ active, payload, orderQty, orderFrom }: { active?: boolean; payload?: Array<{ payload: StockRow }>; orderQty: number | null; orderFrom: string | null }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  const now = row.label === NOW_LABEL;
  // From the day the suggested order would arrive, only the stock with that order is shown; before it, only the stock as it stands.
  const assumed = !now && orderFrom !== null && row.withOrder !== null && row.day >= orderFrom;
  return (
    <div className="td-tooltip">
      <strong>{now ? "Hiện tại" : `${weekday(row.day)}, ${shortDay(row.day)}`}</strong>
      {assumed
        ? <p><i className="td-swatch order" /> Tồn cuối ngày nếu nhập {orderQty === null ? "theo gợi ý" : `${fmt(orderQty)} sản phẩm`} (giả định): <b>{fmt(row.withOrder!)}</b></p>
        : <p><i className="td-swatch stock" /> {now ? "Tồn hiện tại" : "Tồn cuối ngày"}: <b>{fmt(row.stock)}</b></p>}
      {row.arrivals.map((arrival) => <p className="td-tooltip-marker" key={arrival} style={{ color: TONES.good }}>● Hàng về: {arrival}</p>)}
    </div>
  );
}

/** The stock over the next days of a stock-risk alert: where it runs out, when goods come, and what the suggested order would change. */
export function StockChart({ result, currentStock }: { result: StockProjectionResult; currentStock: number | null }) {
  const model = useMemo(() => buildStockChart(result, currentStock), [result, currentStock]);
  if (!model) return null;
  const { rows, markers, shortage, safetyStock, withOrderQty } = model;
  const label = `Biểu đồ tồn kho dự kiến. ${model.keyDates.join(" ")}`;

  return (
    <figure className="td-chart">
      <MilestoneStrip items={model.milestones} />
      <div aria-label={label} className="td-chart-frame" role="img">
        <ResponsiveContainer height={300} initialDimension={{ width: 760, height: 300 }} width="100%">
          <ComposedChart accessibilityLayer={false} data={rows} margin={{ top: 40, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            {shortage && <ReferenceArea fill="#fee2e2" fillOpacity={0.8} ifOverflow="visible" label={{ value: `Thiếu hàng ~${fmt(shortage.days)} ngày`, position: "insideBottom", fill: "#b91c1c", fontSize: 11, fontWeight: 700 }} x1={shortage.from} x2={shortage.to} />}
            <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="label" interval={4} tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} />
            <YAxis allowDecimals={false} axisLine={false} domain={[0, "auto"]} tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} width={34} />
            <Tooltip content={<StockTooltip orderFrom={model.withOrderFrom} orderQty={withOrderQty} />} cursor={{ stroke: "#94a3b8", strokeDasharray: "3 3" }} isAnimationActive={false} />
            {safetyStock !== null && safetyStock > 0 && <ReferenceLine label={{ value: `Tồn dự phòng ${fmt(safetyStock)}`, position: "insideTopRight", fill: "#92400e", fontSize: 11 }} stroke="#d97706" strokeDasharray="6 4" y={safetyStock} />}
            <Area dataKey="stock" dot={false} fill="#bfdbfe" fillOpacity={0.6} isAnimationActive={false} name="Tồn dự kiến" stroke="#1d4ed8" strokeWidth={2.5} type="linear" />
            {withOrderQty !== null && <Line dataKey="withOrder" dot={false} isAnimationActive={false} name="Nếu nhập theo gợi ý" stroke="#15803d" strokeDasharray="6 4" strokeWidth={2} type="linear" />}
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
      <figcaption className="td-chart-legend">
        <span><i className="td-swatch stock" /> Tồn dự kiến cuối mỗi ngày</span>
        {withOrderQty !== null && <span><i className="td-swatch order" /> Tồn nếu nhập {fmt(withOrderQty)} sản phẩm hôm nay (giả định)</span>}
        {shortage && <span><i className="td-swatch shortage" /> Ngày thiếu hàng</span>}
        {safetyStock !== null && safetyStock > 0 && <span><i className="td-swatch safety" /> Tồn dự phòng</span>}
      </figcaption>
      {model.notes.map((note) => <p className="bd-modal-note" key={note}>{note}</p>)}
    </figure>
  );
}
