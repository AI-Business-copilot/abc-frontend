import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { SALES_TONES } from "./sales-forecast-chart";

/** One re-run week of block 3: the forecast and what sold over its scored days. */
export interface ReplayWeekBar { key: string; label: string; full: string; days: string; predicted: number; actual: number }

/** The forecast in block 1's neutral grey with its edge; what sold in solid slate, never an action or warning colour. */
export const REPLAY_TONES = { forecastFill: SALES_TONES.forecastFill, forecastEdge: SALES_TONES.forecastEdge, actual: "#64748b" } as const;

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const tick = { fill: "#475569", fontSize: 12 };

function WeekTooltip({ active, payload, unit }: { active?: boolean; payload?: Array<{ payload: ReplayWeekBar }>; unit: string }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className="td-tooltip">
      <strong>Tuần {row.full}</strong>
      {row.days !== "—" && <p>Ngày được tính: <b>{row.days}</b></p>}
      <p><i className="td-swatch fq-forecast" /> Dự báo: <b>{fmt(row.predicted)} {unit}</b></p>
      <p><i className="td-swatch fq-actual" /> Thực bán: <b>{fmt(row.actual)} {unit}</b></p>
    </div>
  );
}

/** Block 3's weeks side by side, oldest first: the forecast re-made for each and what sold, two series only. */
export function ReplayWeeksChart({ weeks, unit }: { weeks: readonly ReplayWeekBar[]; unit: string }) {
  if (weeks.length < 2) return null;
  return (
    <figure className="td-chart fq-chart">
      <div aria-label={`Biểu đồ so sánh dự báo kiểm tra lại và số thực bán của ${weeks.length} tuần được kiểm tra.`} className="td-chart-frame" role="img">
        <ResponsiveContainer height={210} initialDimension={{ width: 680, height: 210 }} width="100%">
          <BarChart accessibilityLayer={false} barCategoryGap="28%" barGap={3} data={[...weeks]} margin={{ top: 10, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="label" interval={0} tick={tick} tickLine={false} />
            <YAxis allowDecimals={false} axisLine={false} domain={[0, "auto"]} tick={tick} tickLine={false} width={32} />
            <Tooltip allowEscapeViewBox={{ x: false, y: true }} content={<WeekTooltip unit={unit} />} cursor={{ fill: "#e2e8f0", fillOpacity: 0.5 }} isAnimationActive={false} />
            <Bar dataKey="predicted" fill={REPLAY_TONES.forecastFill} isAnimationActive={false} maxBarSize={22} name="Dự báo" radius={[4, 4, 0, 0]} stroke={REPLAY_TONES.forecastEdge} strokeWidth={1} />
            <Bar dataKey="actual" fill={REPLAY_TONES.actual} isAnimationActive={false} maxBarSize={22} name="Thực bán" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="td-chart-legend">
        <span><i className="td-swatch fq-forecast" /> Dự báo</span>
        <span><i className="td-swatch fq-actual" /> Thực bán</span>
      </figcaption>
    </figure>
  );
}
