import { Bar, CartesianGrid, ComposedChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { MilestoneStrip, type Milestone } from "./milestones";
import { shortDay } from "./stock-chart-data";
import type { SlowChartModel, SlowRow } from "./slow-chart-data";

const weekday = (day: string) => new Intl.DateTimeFormat("vi-VN", { weekday: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

function SlowTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: SlowRow }> }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className="td-tooltip">
      <strong>{weekday(row.day)}, {shortDay(row.day)}</strong>
      <p>Bán: <b>{fmt(row.units)}</b></p>
      {row.outOfStock && <p className="td-tooltip-note">Cuối ngày hết hàng</p>}
    </div>
  );
}

/** What the product sold each of its latest days, with the dates that matter above and the quiet days, the last 30 days and the days without stock shaded. */
export function SlowChart({ model, milestones, thresholdDay }: { model: SlowChartModel; milestones: Milestone[]; thresholdDay: string | null }) {
  const { rows, lastSale, quietFrom, quietDays, recent } = model;
  const last = rows[rows.length - 1].label;
  const thresholdLabel = thresholdDay && rows.some((row) => row.day === thresholdDay) ? shortDay(thresholdDay) : null;
  const label = `Biểu đồ số bán từng ngày trong ${fmt(rows.length)} ngày gần nhất. ${lastSale ? `Lần bán gần nhất ngày ${lastSale.label}, đã ${fmt(quietDays)} ngày chưa bán.` : "Không bán được ngày nào."} ${fmt(recent.days)} ngày gần nhất bán ${fmt(recent.units)} sản phẩm.`;
  return (
    <figure className="td-chart">
      <MilestoneStrip items={milestones} />
      <div aria-label={label} className="td-chart-frame" role="img">
        <ResponsiveContainer height={260} initialDimension={{ width: 760, height: 260 }} width="100%">
          <ComposedChart accessibilityLayer={false} data={rows} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            <ReferenceArea fill="#dbeafe" fillOpacity={0.5} ifOverflow="visible" x1={recent.from} x2={last} />
            {model.outOfStockRuns.map((run) => <ReferenceArea fill="#fecaca" fillOpacity={0.85} ifOverflow="visible" key={`${run.from}-${run.to}`} x1={run.from} x2={run.to} />)}
            {quietFrom && quietFrom !== last && <ReferenceArea fill="#fef3c7" fillOpacity={0.8} ifOverflow="visible" x1={quietFrom} x2={last} />}
            <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="label" interval={Math.max(0, Math.floor(rows.length / 8) - 1)} tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} />
            <YAxis allowDecimals={false} axisLine={false} domain={[0, (max: number) => Math.max(2, max)]} tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} width={34} />
            <Tooltip content={<SlowTooltip />} cursor={{ fill: "#e2e8f0", fillOpacity: 0.5 }} isAnimationActive={false} />
            {lastSale && <ReferenceLine stroke="#0f172a" strokeDasharray="4 3" x={lastSale.label} />}
            {thresholdLabel && <ReferenceLine stroke="#b45309" strokeDasharray="4 3" strokeWidth={1.5} x={thresholdLabel} />}
            <Bar dataKey="units" fill="#2563eb" isAnimationActive={false} maxBarSize={14} name="Số bán" radius={[2, 2, 0, 0]} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="td-chart-legend">
        <span><i className="td-swatch recent" /> Số bán mỗi ngày (đã trừ hàng trả)</span>
        <span><i className="td-swatch band-recent" /> {fmt(recent.days)} ngày gần nhất: bán {fmt(recent.units)}</span>
        {quietFrom && <span><i className="td-swatch quiet" /> {fmt(quietDays)} ngày chưa bán</span>}
        {model.outOfStockRuns.length > 0 && <span><i className="td-swatch shortage" /> Ngày hết hàng</span>}
        {lastSale && <span><i className="td-swatch last-sale" /> Lần bán gần nhất</span>}
        {thresholdLabel && <span><i className="td-swatch limit" /> Bắt đầu bị báo</span>}
      </figcaption>
    </figure>
  );
}
