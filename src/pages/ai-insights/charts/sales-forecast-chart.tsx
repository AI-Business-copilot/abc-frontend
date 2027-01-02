import { useEffect, useMemo, useRef, useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { weekBars, weekLabel, type WeekBar } from "../today/sales-overview";
import { HISTORY_DAYS, addDays } from "./chart-utils";

/**
 * The colours of the forecast tab: what sold in soft teal, what is expected in soft blue, told apart by more than
 * colour (the expected bars are light with a dashed edge, the expected line is dashed). Neither is good or bad.
 */
export const SALES_TONES = { actual: "#34b39a", forecastFill: "#dde8fe", forecastEdge: "#7ba6f8", forecastLine: "#7ba6f8" } as const;

const PLOT_HEIGHT = 260;
const shortDate = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const axisTick = { fill: "#5f6b7a", fontSize: 12 };

type Row = { day: string; actual: number | null; forecast: number | null; closed: boolean };

/**
 * The last 28 days of sales and the 28 days ahead, day by day. The days ahead are drawn only when the forecast gives one
 * figure per day; nothing is made up from the totals, and there is no range band, as the service gives no daily range.
 */
export function salesForecastRows(history: Array<{ day: string; units: number }>, daily: number[] | null | undefined, asOf: string | null, closed: Array<{ from: string; to: string }> = []): Row[] {
  const rows: Row[] = history.slice(-HISTORY_DAYS).map((point) => ({ day: point.day, actual: point.units, forecast: null, closed: false }));
  if (asOf && daily?.length) {
    daily.slice(0, 28).forEach((value, index) => {
      const day = addDays(asOf, index + 1);
      rows.push({ day, actual: null, forecast: value, closed: closed.some((range) => day >= range.from && day <= range.to) });
    });
  }
  return rows;
}

function DayTooltip({ active, payload, unit }: { active?: boolean; payload?: Array<{ payload: Row }>; unit: string }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className="td-tooltip fc-tooltip">
      <strong>Ngày: {shortDate(row.day)}</strong>
      {row.actual !== null && <p><i className="fc-swatch actual" /> Đã bán: <b>{fmt(row.actual)} {unit}</b></p>}
      {row.forecast !== null && <p><i className="fc-swatch forecast-line" /> Dự kiến bán: <b>{fmt(row.forecast)} {unit}</b></p>}
      {row.closed && <p className="td-tooltip-note">Cửa hàng nghỉ</p>}
    </div>
  );
}

function WeekTooltip({ active, payload, unit }: { active?: boolean; payload?: Array<{ payload: WeekBar }>; unit: string }) {
  const bar = active ? payload?.[0]?.payload : undefined;
  if (!bar) return null;
  return (
    <div className="td-tooltip fc-tooltip">
      <strong>{weekLabel(bar)}</strong>
      {bar.actual !== null && <p><i className="fc-swatch actual" /> Đã bán: <b>{fmt(bar.actual)} {unit}</b></p>}
      {bar.forecast !== null && <p><i className="fc-swatch forecast-bar" /> Dự kiến bán: <b>{fmt(bar.forecast)} {unit}</b></p>}
      {bar.closedDays > 0 && <p className="td-tooltip-note">Có {bar.closedDays} ngày cửa hàng nghỉ</p>}
    </div>
  );
}

/** The line between the sales and the forecast: "Hôm nay" only when a fresh forecast starts today, else its first day. */
const splitLabel = (start: string, today: string, stale: boolean) => ({
  value: start === today && !stale ? "Hôm nay" : shortDate(start), position: "top" as const, fill: "#334155", fontSize: 12, fontWeight: 700,
});

/** A week's days under its bar: on one line, or on two ("30/11–" over "06/12") when eight of them do not fit side by side. */
function WeekTick({ x, y, payload, byKey, narrow }: { x?: number; y?: number; payload?: { value: string }; byKey: Map<string, WeekBar>; narrow: boolean }) {
  const bar = payload ? byKey.get(payload.value) : undefined;
  if (!bar || x === undefined || y === undefined) return null;
  return (
    <text fill={axisTick.fill} fontSize={axisTick.fontSize} textAnchor="middle" x={x} y={y + 12}>
      {narrow ? <><tspan x={x}>{`${shortDate(bar.from)}–`}</tspan><tspan dy={14} x={x}>{shortDate(bar.to)}</tspan></> : weekLabel(bar)}
    </text>
  );
}

function WeekChart({ bars, today, stale, unit }: { bars: WeekBar[]; today: string; stale: boolean; unit: string }) {
  const start = bars.find((bar) => bar.forecast !== null) ?? null;
  const byKey = new Map(bars.map((bar) => [bar.key, bar]));
  const frame = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const element = frame.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    // About 80px a week label on one line: below that the eight labels would run into each other.
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < 680));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div aria-label={`Biểu đồ tổng số lượng bán thực tế và dự báo theo từng 7 ngày, đơn vị ${unit}.`} className="td-chart-frame fc-chart-frame" ref={frame} role="img">
      <ResponsiveContainer height={PLOT_HEIGHT} initialDimension={{ width: 760, height: PLOT_HEIGHT }} width="100%">
        <ComposedChart accessibilityLayer={false} barCategoryGap="22%" data={bars} margin={{ top: 22, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
          <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="key" height={narrow ? 44 : 30} interval={0} tick={<WeekTick byKey={byKey} narrow={narrow} />} tickLine={false} />
          <YAxis allowDecimals={false} axisLine={false} domain={[0, "auto"]} tick={axisTick} tickLine={false} width={36} />
          <Tooltip content={<WeekTooltip unit={unit} />} cursor={{ fill: "#e2e8f0", fillOpacity: 0.5 }} isAnimationActive={false} />
          {start && <ReferenceLine label={splitLabel(start.from, today, stale)} position="start" stroke="#64748b" strokeDasharray="4 3" x={start.key} />}
          <Bar dataKey="actual" fill={SALES_TONES.actual} isAnimationActive={false} name="Đã bán" radius={[3, 3, 0, 0]} stackId="week" />
          <Bar dataKey="forecast" fill={SALES_TONES.forecastFill} isAnimationActive={false} name="Dự kiến bán" radius={[3, 3, 0, 0]} stackId="week" stroke={SALES_TONES.forecastEdge} strokeDasharray="4 3" strokeWidth={1.5} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function DayChart({ rows, today, stale, unit }: { rows: Row[]; today: string; stale: boolean; unit: string }) {
  const start = rows.find((row) => row.forecast !== null)?.day ?? null;
  return (
    <div aria-label={`Biểu đồ số lượng bán thực tế${start ? " và dự báo" : ""} theo ngày, đơn vị ${unit}.`} className="td-chart-frame fc-chart-frame" role="img">
      <ResponsiveContainer height={PLOT_HEIGHT} initialDimension={{ width: 760, height: PLOT_HEIGHT }} width="100%">
        <ComposedChart accessibilityLayer={false} data={rows} margin={{ top: 22, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
          <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="day" interval={6} tick={axisTick} tickFormatter={shortDate} tickLine={false} />
          <YAxis allowDecimals={false} axisLine={false} domain={[0, "auto"]} tick={axisTick} tickLine={false} width={36} />
          <Tooltip content={<DayTooltip unit={unit} />} cursor={{ fill: "#e2e8f0", fillOpacity: 0.5 }} isAnimationActive={false} />
          {start && <ReferenceLine label={splitLabel(start, today, stale)} stroke="#64748b" strokeDasharray="4 3" x={start} />}
          <Bar dataKey="actual" fill={SALES_TONES.actual} isAnimationActive={false} maxBarSize={14} name="Đã bán" radius={[2, 2, 0, 0]} />
          {start && <Line dataKey="forecast" dot={false} isAnimationActive={false} name="Dự kiến bán" stroke={SALES_TONES.forecastLine} strokeDasharray="6 4" strokeWidth={2} type="monotone" />}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * What sold and what is expected, by week when every day of the four weeks before the forecast and of its four weeks is
 * there (each bar the sum of its own days), else by day; the owner can switch to the days in the same place. The note on
 * stock-outs is said here too, as the chart alone cannot tell a day out of stock from a day without a sale.
 */
export function SalesForecastChart({ history, daily, asOf, today, closed = [], unit = "cái", stale = false, stockoutDays = null }: {
  history: Array<{ day: string; units: number }>;
  daily: number[] | null | undefined;
  asOf: string | null;
  /** The shop's today: the split is called "Hôm nay" when a fresh forecast starts on it, else it shows its first day. */
  today: string;
  closed?: Array<{ from: string; to: string }>;
  unit?: string;
  stale?: boolean;
  /** Stock-out days in the 28 days of history the forecast counted, when it says. */
  stockoutDays?: number | null;
  /** Days of those 28 the ledger could not verify; null when the forecast does not say. Said in block 1, not on the chart. */
  unknownDays?: number | null;
}) {
  const bars = useMemo(() => weekBars(history, daily, asOf, closed), [history, daily, asOf, closed]);
  const rows = useMemo(() => salesForecastRows(history, daily, asOf, closed), [history, daily, asOf, closed]);
  const [mode, setMode] = useState<"week" | "day">(bars ? "week" : "day");
  if (!rows.length) return null;
  const weekly = bars !== null && mode === "week";
  const hasForecast = rows.some((row) => row.forecast !== null);
  const hasActual = rows.some((row) => row.actual !== null);
  // The count is of the 28 days before the forecast: said only when the chart shows those very days.
  const outNote = stockoutDays !== null && stockoutDays > 0 && asOf && history.length > 0 && history[history.length - 1].day === asOf
    ? "Biểu đồ chưa phân biệt được ngày hết hàng với ngày không phát sinh số bán." : null;
  return (
    <figure className="td-chart fc-sales-chart">
      <div className="fc-chart-head">
        <figcaption className="fc-chart-title">{!hasForecast ? "Số lượng đã bán theo ngày" : weekly ? "Số lượng bán thực tế và dự báo theo từng 7 ngày" : "Số lượng bán thực tế và dự báo theo ngày"}</figcaption>
        {bars && (
          <div aria-label="Cách xem biểu đồ" className="fc-chart-modes" role="group">
            <button aria-pressed={mode === "week"} className={mode === "week" ? "active" : undefined} onClick={() => setMode("week")} type="button">Theo tuần</button>
            <button aria-pressed={mode === "day"} className={mode === "day" ? "active" : undefined} onClick={() => setMode("day")} type="button">Theo ngày</button>
          </div>
        )}
      </div>
      {weekly ? <WeekChart bars={bars} stale={stale} today={today} unit={unit} /> : <DayChart rows={rows} stale={stale} today={today} unit={unit} />}
      <p className="td-chart-legend fc-chart-legend">
        {hasActual && <span><i className="fc-swatch actual" /> Đã bán</span>}
        {hasForecast && (weekly
          ? <span><i className="fc-swatch forecast-bar" /> Dự kiến bán</span>
          : <span><i className="fc-swatch forecast-line" /> Dự kiến bán</span>)}
      </p>
      {outNote && <p className="fc-chart-note">{outNote}</p>}
    </figure>
  );
}
