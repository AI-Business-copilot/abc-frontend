import { Area, CartesianGrid, ComposedChart, ReferenceArea, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { MilestoneStrip } from "./milestones";
import { shortDay } from "./stock-chart-data";
import type { ExpiryBand, ExpiryChartModel, ExpiryRow } from "./expiry-chart-data";

const weekday = (day: string) => new Intl.DateTimeFormat("vi-VN", { weekday: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 0 });
const BAND_FILL = { PLAN: "#e0f2fe", DISCOUNT: "#fef3c7", CLEARANCE: "#fee2e2" } as const;
const MARK_COLOR = { now: "#1d4ed8", discount: "#b45309", clearance: "#b91c1c", bad: "#b91c1c" } as const;

function bandOf(bands: ExpiryBand[], rows: ExpiryRow[], row: ExpiryRow) {
  const index = rows.findIndex((item) => item.label === row.label);
  return bands.find((band) => index >= rows.findIndex((item) => item.label === band.from) && index <= rows.findIndex((item) => item.label === band.to)) ?? null;
}

function ExpiryTooltip({ active, payload, bands, rows }: { active?: boolean; payload?: Array<{ payload: ExpiryRow }>; bands: ExpiryBand[]; rows: ExpiryRow[] }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  const band = bandOf(bands, rows, row);
  return (
    <div className="td-tooltip">
      <strong>{weekday(row.day)}, {shortDay(row.day)}</strong>
      <p><i className="td-swatch stock" /> Còn lại nếu bán như hiện nay: <b>{fmt(row.expected)}</b></p>
      {band && <p className="td-tooltip-note">Giai đoạn: {band.title.toLowerCase()}</p>}
    </div>
  );
}

/** What is left of a lot until it expires, with the three stages as coloured bands and a dot with the quantity at each date that matters. */
export function ExpiryChart({ model }: { model: ExpiryChartModel }) {
  const { rows, bands, marks } = model;
  const label = `Biểu đồ số lượng còn lại của lô đến ngày hết hạn. ${model.keyDates.join(" ")}`;

  return (
    <figure className="td-chart">
      <MilestoneStrip items={model.milestones} />
      <div aria-label={label} className="td-chart-frame" role="img">
        <ResponsiveContainer height={280} initialDimension={{ width: 760, height: 280 }} width="100%">
          <ComposedChart accessibilityLayer={false} data={rows} margin={{ top: 28, right: 24, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            {bands.map((band) => (
              <ReferenceArea
                fill={BAND_FILL[band.key]} fillOpacity={0.85} ifOverflow="visible" key={band.key}
                label={{ value: band.title, position: "insideTop", fill: "#475569", fontSize: 11, fontWeight: 650 }}
                x1={band.from} x2={band.to}
              />
            ))}
            <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="label" interval={Math.max(0, Math.floor(rows.length / 8) - 1)} tick={{ fill: "#5f6b7a", fontSize: 11 }} tickLine={false} />
            <YAxis allowDecimals={false} axisLine={false} domain={[0, "auto"]} tick={{ fill: "#5f6b7a", fontSize: 11 }} tickLine={false} width={36} />
            <Tooltip content={<ExpiryTooltip bands={bands} rows={rows} />} cursor={{ stroke: "#94a3b8", strokeDasharray: "3 3" }} isAnimationActive={false} />
            <Area dataKey="expected" dot={false} fill="#bfdbfe" fillOpacity={0.6} isAnimationActive={false} name="Còn lại nếu bán như hiện nay" stroke="#1d4ed8" strokeWidth={2.5} type="linear" />
            {marks.filter((mark) => mark.tone !== "now").map((mark) => (
              <ReferenceLine key={`line-${mark.tone}-${mark.label}`} stroke={MARK_COLOR[mark.tone]} strokeDasharray="4 3" strokeWidth={1.5} x={mark.label} />
            ))}
            {marks.map((mark) => (
              <ReferenceDot
                fill={MARK_COLOR[mark.tone]} ifOverflow="visible" key={`dot-${mark.tone}-${mark.label}`}
                label={{ value: `~${fmt(mark.left)}`, position: "top", fill: MARK_COLOR[mark.tone], fontSize: 11, fontWeight: 700 }}
                r={5} stroke="#fff" x={mark.label} y={mark.left}
              />
            ))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="td-chart-legend">
        <span><i className="td-swatch stock" /> Số còn lại nếu bán như hiện nay</span>
        {bands.map((band) => <span key={band.key}><i className="td-swatch" style={{ background: BAND_FILL[band.key], border: "1px solid #cbd5e1" }} /> {band.title}</span>)}
      </figcaption>
    </figure>
  );
}
