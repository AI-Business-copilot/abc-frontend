import { useMemo } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { StockProjectionResult } from "@/api/ai-insights";
import type { PlanChart } from "../today/plan-schedule";
import { MilestoneStrip } from "./milestones";
import { NOW_LABEL, buildStockChart, orderLineLabel, shortDay, soldOn, type StockRow } from "./stock-chart-data";

const TONES = { bad: "#dc2626", good: "#16a34a", info: "#475569" } as const;
const weekday = (day: string) => new Intl.DateTimeFormat("vi-VN", { weekday: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

export function StockTooltip({ active, payload, orderQty, orderFrom, orderWhen = "hôm nay", unit, orderLabel }: { active?: boolean; payload?: Array<{ payload: StockRow }>; orderQty: number | null; orderFrom: string | null; orderWhen?: string | null; unit: string; orderLabel?: string | null }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  const now = row.origin !== undefined;
  const today = row.origin === NOW_LABEL;
  // From the day the suggested order would arrive, only the stock with that order is shown; before it, only the stock as it stands.
  const assumed = !now && orderFrom !== null && row.withOrder !== null && row.day >= orderFrom;
  const start = assumed ? row.startWithOrder : row.startOfDay;
  const received = (assumed ? row.receivedWithOrder : row.received) ?? 0;
  const end = assumed ? row.withOrder! : row.stock;
  // A day a lot reaches its handling mark: why the stock falls by more than the day's sales. Every part of the day is shown
  // (arrive, take out, sell) so the figures add up to the end of the day; what is sold is told apart from the demand when short.
  const sold = row.writeOff !== null && start !== null ? soldOn(start, received, row.writeOff, end) : null;
  const short = sold !== null && row.demand !== null && row.demand - sold > 0.05;
  return (
    <div className="td-tooltip">
      <strong>{now ? row.origin : `${weekday(row.day)}, ${shortDay(row.day)}`}</strong>
      {sold !== null && (
        <dl className="td-tooltip-day">
          <div><dt>Tồn đầu ngày</dt><dd>{fmt(start!)} {unit}</dd></div>
          {received > 0 && <div><dt>Cộng hàng dự kiến nhận</dt><dd>{fmt(received)} {unit}</dd></div>}
          <div><dt>Trừ hàng không còn bán được do đến mốc xử lý</dt><dd>{fmt(row.writeOff!)} {unit}</dd></div>
          <div><dt>{short ? "Trừ lượng dự kiến bán được" : "Trừ lượng dự kiến bán"}</dt><dd>{fmt(sold)} {unit}</dd></div>
          {short && <div><dt>Nhu cầu dự báo</dt><dd>{fmt(row.demand!)} {unit}, thiếu {fmt(Math.round((row.demand! - sold) * 10) / 10)} {unit}</dd></div>}
        </dl>
      )}
      {assumed
        ? <p><i className="td-swatch order" /> {orderLabel ?? orderLineLabel(orderQty === null ? "theo gợi ý" : `${fmt(orderQty)} ${unit}`, orderWhen)}: <b>{fmt(row.withOrder!)} {unit}</b></p>
        : <p><i className="td-swatch stock" /> {now ? (today ? "Tồn kho có thể bán hiện tại" : "Tồn kho có thể bán tại ngày bắt đầu") : "Tồn có thể bán cuối ngày"}: <b>{fmt(row.stock)} {unit}</b></p>}
      {row.arrivals.map((arrival) => <p className="td-tooltip-marker" key={arrival} style={{ color: TONES.good }}>● {arrival}</p>)}
      {row.marks?.map((mark) => <p className="td-tooltip-marker" key={mark}>● {mark}</p>)}
    </div>
  );
}

/** The stock over the next days of a stock-risk alert: where it runs out, when goods come, and what the suggested order would change. */
export function StockChart({ result, currentStock, unit = "cái", estimated, plan = null }: { result: StockProjectionResult; currentStock: number | null; unit?: string; estimated?: ReadonlySet<string>; plan?: PlanChart | null }) {
  const model = useMemo(() => buildStockChart(result, currentStock, unit, undefined, estimated, plan), [result, currentStock, unit, estimated, plan]);
  if (!model) return null;
  const { rows, markers, shortage, laterShortages, safetyStock, withOrderQty } = model;
  const label = `${model.title} ${model.keyDates.join(" ")}`;
  // Names on the lines take turns on two rows, counted over the named ones only.
  let named = 0;

  return (
    <figure className="td-chart">
      <MilestoneStrip compact={model.plan} items={model.milestones} />
      <div aria-label={label} className="td-chart-frame" role="img">
        <ResponsiveContainer height={300} initialDimension={{ width: 760, height: 300 }} width="100%">
          <ComposedChart accessibilityLayer={false} data={rows} margin={{ top: 40, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            {shortage && <ReferenceArea fill="#fee2e2" fillOpacity={0.8} ifOverflow="visible" label={model.shortageLabel ? { value: model.shortageLabel, position: "insideBottom", fill: "#b91c1c", fontSize: 11, fontWeight: 700 } : undefined} x1={shortage.from} x2={shortage.to} />}
            {laterShortages.map((band, index) => <ReferenceArea fill="#fecaca" fillOpacity={0.45} ifOverflow="visible" key={band.from} label={index === 0 && model.laterLabel ? { value: model.laterLabel, position: "insideBottom", fill: "#b91c1c", fontSize: 11 } : undefined} stroke="#fca5a5" strokeDasharray="4 3" x1={band.from} x2={band.to} />)}
            <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="label" interval={4} tick={{ fill: "#5f6b7a", fontSize: 11 }} tickLine={false} />
            <YAxis allowDecimals={false} axisLine={false} domain={[0, "auto"]} tick={{ fill: "#5f6b7a", fontSize: 11 }} tickLine={false} width={34} />
            <Tooltip content={<StockTooltip orderFrom={model.withOrderFrom} orderLabel={model.plan ? model.orderLabel : null} orderQty={withOrderQty} orderWhen={model.orderWhen} unit={unit} />} cursor={{ stroke: "#94a3b8", strokeDasharray: "3 3" }} isAnimationActive={false} />
            {safetyStock !== null && safetyStock > 0 && <ReferenceLine label={{ value: `Tồn kho dự phòng ${fmt(safetyStock)}`, position: "insideTopRight", fill: "#92400e", fontSize: 11 }} stroke="#d97706" strokeDasharray="6 4" y={safetyStock} />}
            <Area dataKey="stock" dot={false} fill="#bfdbfe" fillOpacity={model.plan ? 0.3 : 0.6} isAnimationActive={false} name={model.stockLabel} stroke="#1d4ed8" strokeOpacity={model.plan ? 0.45 : 1} strokeWidth={model.plan ? 2 : 2.5} type="linear" />
            {withOrderQty !== null && <Line dataKey="withOrder" dot={false} isAnimationActive={false} name={model.orderLabel ?? undefined} stroke="#15803d" strokeDasharray={model.plan ? undefined : "6 4"} strokeWidth={model.plan ? 2.5 : 2} type="linear" />}
            {markers.map((marker) => (
              <ReferenceLine
                key={`${marker.key}-${marker.label}`}
                label={marker.label === null ? undefined : { value: marker.label, position: "top", fill: TONES[marker.tone], fontSize: 11, fontWeight: 700, dy: named++ % 2 === 0 ? 0 : -13, textAnchor: marker.anchor ?? "middle" }}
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
        {model.plan && withOrderQty !== null && <span><i className="td-swatch order solid" /> {model.orderLabel}</span>}
        <span><i className={`td-swatch stock${model.plan ? " faint" : ""}`} /> {model.stockLabel}</span>
        {!model.plan && withOrderQty !== null && <span><i className="td-swatch order" /> {model.orderLabel}</span>}
        {(shortage || laterShortages.length > 0) && <span><i className="td-swatch shortage" /> {model.shortageLegend}</span>}
        {safetyStock !== null && safetyStock > 0 && <span><i className="td-swatch safety" /> Tồn kho dự phòng</span>}
      </figcaption>
      {model.notes.map((note) => <p className="bd-modal-note" key={note}>{note}</p>)}
    </figure>
  );
}
