import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { SALES_TONES } from "./sales-forecast-chart";

/** One re-run week of block 3: the forecast and what sold over its scored days. */
export interface ReplayWeekBar { key: string; label: string; full: string; days: string; predicted: number; actual: number;
  /** A short word under the week's label, such as "Gần nhất": the mark is never told by colour alone. */
  mark?: string }

/** The same colours as block 1's chart: the forecast light blue with its edge, what sold in solid teal. */
export const REPLAY_TONES = { forecastFill: SALES_TONES.forecastFill, forecastEdge: SALES_TONES.forecastEdge, actual: SALES_TONES.actual } as const;

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const tick = { fill: "#475569", fontSize: 12 };

/** The gap of a week in units, as the table says it: "Cao hơn 8,7 chai", "Bằng nhau". */
function gapLine(predicted: number, actual: number, unit: string): string {
  const gap = predicted - actual;
  if (gap === 0) return "Bằng nhau";
  const size = Math.round(Math.abs(gap) * 10) === 0 ? "dưới 0,1" : fmt(Math.abs(gap));
  return `${gap > 0 ? "Cao hơn" : "Thấp hơn"} ${size} ${unit}`;
}

function WeekTooltip({ active, payload, unit, forecastName }: { active?: boolean; payload?: Array<{ payload: ReplayWeekBar }>; unit: string; forecastName: string }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className="td-tooltip">
      <strong>Tuần {row.full}</strong>
      {row.days !== "—" && <p>Ngày được tính: <b>{row.days}</b></p>}
      <p><i className="td-swatch fq-forecast" /> {forecastName}: <b>{fmt(row.predicted)} {unit}</b></p>
      <p><i className="td-swatch fq-actual" /> Thực bán: <b>{fmt(row.actual)} {unit}</b></p>
      <p>Chênh lệch: <b>{gapLine(row.predicted, row.actual, unit)}</b></p>
    </div>
  );
}

/** The week's label, and its mark on a second line when it has one. */
function MarkedTick({ x = 0, y = 0, payload, marks }: { x?: number; y?: number; payload?: { value: string }; marks: ReadonlyMap<string, string> }) {
  const mark = payload ? marks.get(payload.value) : undefined;
  return (
    <g transform={`translate(${x},${y})`}>
      <text dy={12} fill={tick.fill} fontSize={tick.fontSize} textAnchor="middle">{payload?.value}</text>
      {mark && <text dy={27} fill="#334155" fontSize={12} fontWeight={600} textAnchor="middle">{mark}</text>}
    </g>
  );
}

/** Block 3's weeks side by side, oldest first: the forecast re-made for each and what sold, two series only. */
export function ReplayWeeksChart({ weeks, unit, forecastName = "Dự báo khi kiểm tra" }: { weeks: readonly ReplayWeekBar[]; unit: string; forecastName?: string }) {
  if (weeks.length < 2) return null;
  const spoken = weeks.map((week) => `${week.label}${week.mark ? ` (${week.mark.toLowerCase()})` : ""}: ${forecastName.toLowerCase()} ${fmt(week.predicted)}, thực bán ${fmt(week.actual)} ${unit}`).join("; ");
  const marks = new Map(weeks.flatMap((week) => (week.mark ? [[week.label, week.mark] as const] : [])));
  const height = marks.size ? 176 : 160;
  return (
    <figure className="td-chart fq-chart">
      <div aria-label={`Biểu đồ ${forecastName.toLowerCase()} và số thực bán của ${weeks.length} tuần được kiểm tra. ${spoken}.`} className="td-chart-frame" role="img">
        <ResponsiveContainer height={height} initialDimension={{ width: 680, height }} width="100%">
          <BarChart accessibilityLayer={false} barCategoryGap="28%" barGap={3} data={[...weeks]} margin={{ top: 10, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="label" height={marks.size ? 46 : 30} interval={0} tick={marks.size ? <MarkedTick marks={marks} /> : tick} tickLine={false} />
            <YAxis allowDecimals={false} axisLine={false} domain={[0, "auto"]} tick={tick} tickLine={false} width={32} />
            <Tooltip allowEscapeViewBox={{ x: false, y: true }} content={<WeekTooltip forecastName={forecastName} unit={unit} />} cursor={{ fill: "#e2e8f0", fillOpacity: 0.5 }} isAnimationActive={false} />
            <Bar dataKey="predicted" fill={REPLAY_TONES.forecastFill} isAnimationActive={false} maxBarSize={22} name={forecastName} radius={[4, 4, 0, 0]} stroke={REPLAY_TONES.forecastEdge} strokeWidth={1} />
            <Bar dataKey="actual" fill={REPLAY_TONES.actual} isAnimationActive={false} maxBarSize={22} name="Thực bán" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="td-chart-legend">
        <span><i className="td-swatch fq-forecast" /> {forecastName}</span>
        <span><i className="td-swatch fq-actual" /> Thực bán</span>
      </figcaption>
    </figure>
  );
}
