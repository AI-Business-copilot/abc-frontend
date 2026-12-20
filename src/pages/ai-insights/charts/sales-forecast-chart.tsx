import { useMemo } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { HISTORY_DAYS, addDays } from "./chart-utils";

/** The colours of the forecast tab: what sold is neutral, what is expected is blue (the expected demand of the alert tab). */
export const SALES_TONES = { actual: "#94a3b8", forecast: "#2563eb" } as const;

const shortDate = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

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

function ChartTooltip({ active, payload, unit }: { active?: boolean; payload?: Array<{ payload: Row }>; unit: string }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className="td-tooltip">
      <strong>Ngày: {shortDate(row.day)}</strong>
      {row.actual !== null && <p><i className="fc-swatch actual" /> Đã bán: <b>{fmt(row.actual)} {unit}</b></p>}
      {row.forecast !== null && <p><i className="fc-swatch forecast" /> Dự kiến bán: <b>{fmt(row.forecast)} {unit}</b></p>}
      {row.closed && <p className="td-tooltip-note">Cửa hàng nghỉ</p>}
    </div>
  );
}

export function SalesForecastChart({ history, daily, asOf, today, closed = [], unit = "cái" }: {
  history: Array<{ day: string; units: number }>;
  daily: number[] | null | undefined;
  asOf: string | null;
  /** The shop's today: the split is called "Hôm nay" when the forecast starts on it, else it shows its first day. */
  today: string;
  closed?: Array<{ from: string; to: string }>;
  unit?: string;
}) {
  const rows = useMemo(() => salesForecastRows(history, daily, asOf, closed), [history, daily, asOf, closed]);
  if (!rows.length) return null;
  const start = rows.find((row) => row.forecast !== null)?.day ?? null;
  const hasActual = rows.some((row) => row.actual !== null);
  const label = `Biểu đồ số lượng bán thực tế${start ? " và dự báo" : ""} theo ngày, đơn vị ${unit}.`;
  return (
    <figure className="td-chart fc-sales-chart">
      <figcaption className="fc-chart-title">Số lượng bán thực tế và dự báo</figcaption>
      <div aria-label={label} className="td-chart-frame" role="img">
        <ResponsiveContainer height={190} initialDimension={{ width: 760, height: 190 }} width="100%">
          <ComposedChart accessibilityLayer={false} data={rows} margin={{ top: 18, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="day" interval={6} tick={{ fill: "#5f6b7a", fontSize: 11 }} tickFormatter={shortDate} tickLine={false} />
            <YAxis allowDecimals={false} axisLine={false} domain={[0, "auto"]} tick={{ fill: "#5f6b7a", fontSize: 11 }} tickLine={false} width={34} />
            <Tooltip content={<ChartTooltip unit={unit} />} cursor={{ fill: "#e2e8f0", fillOpacity: 0.5 }} isAnimationActive={false} />
            {start && (
              <ReferenceLine
                label={{ value: start === today ? "Hôm nay" : shortDate(start), position: "top", fill: "#334155", fontSize: 11, fontWeight: 700 }}
                stroke="#64748b" strokeDasharray="4 3" x={start}
              />
            )}
            <Bar dataKey="actual" fill={SALES_TONES.actual} isAnimationActive={false} maxBarSize={14} name="Số lượng bán thực tế" radius={[2, 2, 0, 0]} />
            {start && <Line dataKey="forecast" dot={false} isAnimationActive={false} name="Số lượng bán dự kiến" stroke={SALES_TONES.forecast} strokeDasharray="6 4" strokeWidth={2.2} type="monotone" />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="td-chart-legend">
        {hasActual && <span><i className="fc-swatch actual" /> Số lượng bán thực tế</span>}
        {start && <span><i className="fc-swatch forecast" /> Số lượng bán dự kiến</span>}
      </p>
    </figure>
  );
}
