import { useMemo } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { HISTORY_DAYS, addDays, demandSummary, forecastDays, movingAverage, type ChartMarker, type DemandForecast, type DemandPoint } from "./chart-utils";

export { addDays, demandSummary, forecastDays, movingAverage, type ChartMarker, type DemandForecast, type DemandPoint };

const TONES = { bad: "#dc2626", good: "#16a34a", info: "#475569" } as const;
const SEGMENTS = [
  { from: 0, to: 6, label: "Ngày 1–7" },
  { from: 7, to: 13, label: "Ngày 8–14" },
  { from: 14, to: 27, label: "Ngày 15–28" },
] as const;

const shortDate = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const weekday = (day: string) => new Intl.DateTimeFormat("vi-VN", { weekday: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

type Row = {
  day: string; label: string; actual: number | null; forecast: number | null; average: number | null;
  /** What the product usually sells on that weekday; only on the days ahead, and only when given. */
  usual: number | null;
  segment: (typeof SEGMENTS)[number]["label"] | null; segmentTotal: number | null;
};

export function buildRows(history: DemandPoint[], forecast: DemandForecast | null, asOf: string | null, perDay = true, reference: number[] | null = null): Row[] {
  const recent = history.slice(-HISTORY_DAYS);
  const anchor = asOf ?? recent[recent.length - 1]?.day ?? null;
  const averages = movingAverage(recent.map((point) => point.units));
  const rows: Row[] = recent.map((point, index) => ({
    day: point.day, label: shortDate(point.day), actual: point.units, forecast: null, average: averages[index], usual: null, segment: null, segmentTotal: null,
  }));
  if (forecast && anchor) {
    const totals = [forecast.d7, forecast.d14 - forecast.d7, forecast.d28 - forecast.d14];
    forecastDays(forecast).forEach((value, index) => {
      const segmentIndex = SEGMENTS.findIndex((segment) => index >= segment.from && index <= segment.to);
      const day = addDays(anchor, index + 1);
      // Without the per-day bars the days ahead stay on the axis, empty, so the dates of the alert can be marked on them.
      rows.push({ day, label: shortDate(day), actual: null, forecast: perDay ? value : null, average: null, usual: perDay && reference ? reference[index] ?? null : null, segment: SEGMENTS[segmentIndex].label, segmentTotal: totals[segmentIndex] });
    });
  }
  return rows;
}

function ChartTooltip({ active, payload, markers }: { active?: boolean; payload?: Array<{ payload: Row }>; markers: ChartMarker[] }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  const here = markers.filter((marker) => marker.day === row.day);
  return (
    <div className="td-tooltip">
      <strong>{weekday(row.day)}, {shortDate(row.day)}</strong>
      {row.actual !== null && <p><i className="td-swatch actual" /> Đã bán: <b>{fmt(row.actual)}</b></p>}
      {row.average !== null && <p><i className="td-swatch line" /> Trung bình 7 ngày: <b>{fmt(row.average)}</b>/ngày</p>}
      {row.forecast !== null && <>
        <p><i className="td-swatch forecast" /> Dự báo: <b>{fmt(row.forecast)}</b>/ngày</p>
        {row.usual !== null && <p><i className="td-swatch usual" /> Thường lệ: <b>{fmt(row.usual)}</b>/ngày</p>}
        <p className="td-tooltip-note">{row.segment}: tổng dự kiến {fmt(row.segmentTotal ?? 0)}</p>
      </>}
      {here.map((marker) => <p className="td-tooltip-marker" key={marker.label} style={{ color: TONES[marker.tone] }}>● {marker.label}</p>)}
    </div>
  );
}

export function DemandChart({ history, forecast, asOf, markers = [], perDay = true, reference = null, compact = false }: {
  history: DemandPoint[]; forecast: DemandForecast | null; asOf: string | null; markers?: ChartMarker[];
  /** The usual sales of each of the 28 days ahead (weekday mean of plain days), drawn as a dashed line next to the forecast. */
  reference?: number[] | null;
  /** Draw the forecast day by day; when false the days ahead are left empty and only the totals over 7, 14 and 28 days are given. */
  perDay?: boolean;
  /** A short chart for a summary: lower, without the totals by period, with a one-line legend. */
  compact?: boolean;
}) {
  const rows = useMemo(() => buildRows(history, forecast, asOf, perDay, reference), [history, forecast, asOf, perDay, reference]);
  if (!rows.length) return null;

  const summary = demandSummary(history, forecast);
  const forecastRows = rows.filter((row) => row.segment !== null);
  const visibleMarkers = markers.filter((marker) => rows.some((row) => row.day === marker.day));
  const hasAverage = rows.some((row) => row.average !== null);
  const hasUsual = rows.some((row) => row.usual !== null);
  const label = `Biểu đồ số lượng bán: ${summary.days} ngày gần nhất bán ${fmt(summary.total)} sản phẩm${summary.next7 === null ? "" : `, dự báo 7 ngày tới khoảng ${fmt(summary.next7)} sản phẩm`}.`;

  return (
    <figure className="td-chart">
      <div aria-label={label} className="td-chart-frame" role="img">
        <ResponsiveContainer height={compact ? 170 : 280} initialDimension={{ width: 760, height: compact ? 170 : 280 }} width="100%">
          <ComposedChart accessibilityLayer={false} data={rows} margin={{ top: compact ? 12 : 34, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            {forecastRows.length > 0 && <>
              <ReferenceArea fill="#ffedd5" fillOpacity={0.55} ifOverflow="visible" x1={forecastRows[0].day} x2={forecastRows[forecastRows.length - 1].day} />
              {perDay && SEGMENTS.slice(1).map((segment) => forecastRows[segment.from] && (
                <ReferenceLine key={segment.label} stroke="#fb923c" strokeDasharray="2 4" strokeOpacity={0.8} x={forecastRows[segment.from].day} />
              ))}
            </>}
            <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="day" interval={6} tick={{ fill: "#5f6b7a", fontSize: 11 }} tickFormatter={shortDate} tickLine={false} />
            <YAxis allowDecimals={false} axisLine={false} domain={[0, "auto"]} tick={{ fill: "#5f6b7a", fontSize: 11 }} tickLine={false} width={34} />
            <Tooltip content={<ChartTooltip markers={visibleMarkers} />} cursor={{ fill: "#e2e8f0", fillOpacity: 0.5 }} isAnimationActive={false} />
            <Bar dataKey="actual" fill="#3b82f6" isAnimationActive={false} maxBarSize={14} name="Đã bán" radius={[2, 2, 0, 0]} stackId="demand" />
            {perDay && <Bar dataKey="forecast" fill="#fdba74" isAnimationActive={false} maxBarSize={14} name="Dự báo" radius={[2, 2, 0, 0]} stackId="demand" stroke="#ea580c" strokeDasharray="2 2" strokeWidth={0.8} />}
            {hasUsual && <Line dataKey="usual" dot={false} isAnimationActive={false} name="Thường lệ" stroke="#64748b" strokeDasharray="5 4" strokeWidth={1.5} type="stepAfter" />}
            {hasAverage && <Line connectNulls dataKey="average" dot={false} isAnimationActive={false} name="Trung bình 7 ngày" stroke="#1e3a8a" strokeWidth={2} type="monotone" />}
            {visibleMarkers.map((marker, index) => (
              <ReferenceLine
                key={`${marker.day}-${marker.label}`}
                label={{ value: marker.label, position: "top", fill: TONES[marker.tone], fontSize: 11, fontWeight: 700, dy: index % 2 === 0 ? 0 : -13 }}
                stroke={TONES[marker.tone]}
                strokeDasharray="4 3"
                strokeWidth={1.5}
                x={marker.day}
              />
            ))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {!compact && forecast && forecastRows.length > 0 && perDay && (
        <ul aria-label="Dự kiến bán theo khoảng ngày" className="td-chart-segments">
          {SEGMENTS.map((segment, index) => {
            const row = forecastRows[segment.from];
            return row && <li className={index % 2 === 0 ? "even" : "odd"} key={segment.label}><span>{segment.label}</span><strong>~{fmt(row.segmentTotal ?? 0)}</strong><small>≈ {fmt((row.segmentTotal ?? 0) / (segment.to - segment.from + 1))}/ngày</small></li>;
          })}
          <li className="total"><span>28 ngày tới</span><strong>~{fmt(forecast.d28)}</strong><small>tổng dự kiến</small></li>
        </ul>
      )}
      {!compact && forecast && forecastRows.length > 0 && !perDay && (
        <ul aria-label="Dự kiến bán trong các ngày tới" className="td-chart-segments">
          {[["7 ngày tới", forecast.d7], ["14 ngày tới", forecast.d14], ["28 ngày tới", forecast.d28]].map(([title, total]) => (
            <li className="even" key={title}><span>{title}</span><strong>~{fmt(Number(total))}</strong><small>sản phẩm dự kiến bán</small></li>
          ))}
        </ul>
      )}
      {compact ? (
        <figcaption className="td-chart-legend">
          <span><i className="td-swatch actual" /> Đã bán</span>
          {hasAverage && <span><i className="td-swatch line" /> Trung bình 7 ngày</span>}
          {forecastRows.length > 0 && <span><i className="td-swatch forecast" /> Dự báo</span>}
          {hasUsual && <span><i className="td-swatch usual" /> Bình thường</span>}
        </figcaption>
      ) : <figcaption className="td-chart-legend">
        <span><i className="td-swatch actual" /> Đã bán (số liệu POS, chưa trừ hàng trả)</span>
        {hasAverage && <span><i className="td-swatch line" /> Trung bình 7 ngày</span>}
        {hasUsual && <span><i className="td-swatch usual" /> Mức bán thường lệ theo thứ (không khuyến mãi)</span>}
        {forecastRows.length > 0 && perDay && <span><i className="td-swatch forecast" /> {forecast?.daily?.length === 28 ? "Dự báo từng ngày, đã tính khuyến mãi, ngày lễ và ngày nghỉ" : "Dự báo: trung bình mỗi ngày của từng khoảng (1–7, 8–14, 15–28), không phải dự báo từng ngày"}</span>}
        {forecastRows.length > 0 && !perDay && <span><i className="td-swatch forecast" /> Vùng 28 ngày tới: chỉ ghi tổng dự kiến, không chia từng ngày</span>}
      </figcaption>}
    </figure>
  );
}
