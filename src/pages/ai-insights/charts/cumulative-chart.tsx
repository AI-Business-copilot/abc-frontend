import { CartesianGrid, ComposedChart, ErrorBar, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from "recharts";

import type { CumulativeRow } from "../today/forecast-model";

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 0 });
const shortDate = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

type Row = CumulativeRow & { mark: number | null; range: [number, number] | null };

function CumulativeTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: Row }> }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className="td-tooltip">
      <strong>Đến hết {shortDate(row.date)} (ngày {row.day})</strong>
      <p><i className="td-swatch forecast" /> Dự báo cộng dồn: <b>{fmt(row.forecast)}</b></p>
      {row.usual !== null && <p><i className="td-swatch usual" /> Thường lệ cộng dồn: <b>{fmt(row.usual)}</b></p>}
      {row.low !== null && row.high !== null && <p className="td-tooltip-note">Khả năng cao (80%): {fmt(row.low)} – {fmt(row.high)}</p>}
    </div>
  );
}

/**
 * The 28 days ahead added up, so the totals the order is built on can be read off; the 80% range is drawn only where it was
 * calibrated (the 7, 14 and 28-day totals), not invented for the days between.
 */
export function CumulativeChart({ rows }: { rows: CumulativeRow[] }) {
  if (!rows.length) return null;
  const data: Row[] = rows.map((row) => ({
    ...row,
    mark: row.low !== null && row.high !== null ? row.forecast : null,
    range: row.low !== null && row.high !== null ? [row.forecast - row.low, row.high - row.forecast] : null,
  }));
  const last = rows[rows.length - 1];
  const hasUsual = rows.some((row) => row.usual !== null);
  const hasRange = data.some((row) => row.range !== null);
  const label = `Biểu đồ số bán dự báo cộng dồn 28 ngày tới: tổng khoảng ${fmt(last.forecast)} sản phẩm${last.low !== null && last.high !== null ? `, khả năng cao trong khoảng ${fmt(last.low)}–${fmt(last.high)}` : ""}.`;
  return (
    <figure className="td-chart">
      <div aria-label={label} className="td-chart-frame" role="img">
        <ResponsiveContainer height={240} initialDimension={{ width: 760, height: 240 }} width="100%">
          <ComposedChart accessibilityLayer={false} data={data} margin={{ top: 16, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="day" interval={6} tick={{ fill: "#5f6b7a", fontSize: 11 }} tickFormatter={(day: number) => `Ngày ${day}`} tickLine={false} />
            <YAxis allowDecimals={false} axisLine={false} domain={[0, "auto"]} tick={{ fill: "#5f6b7a", fontSize: 11 }} tickLine={false} width={40} />
            <Tooltip content={<CumulativeTooltip />} isAnimationActive={false} />
            <Line dataKey="forecast" dot={false} isAnimationActive={false} name="Dự báo cộng dồn" stroke="#ea580c" strokeWidth={2} type="monotone" />
            {hasUsual && <Line dataKey="usual" dot={false} isAnimationActive={false} name="Thường lệ cộng dồn" stroke="#64748b" strokeDasharray="5 4" strokeWidth={1.5} type="monotone" />}
            {hasRange && (
              <Scatter dataKey="mark" fill="#c2410c" isAnimationActive={false} name="Khoảng 80%">
                <ErrorBar dataKey="range" direction="y" stroke="#c2410c" strokeWidth={1.5} width={8} />
              </Scatter>
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="td-chart-legend">
        <span><i className="td-swatch forecast" /> Dự báo cộng dồn từ ngày mai</span>
        {hasUsual && <span><i className="td-swatch usual" /> Mức bán thường lệ cộng dồn</span>}
        {hasRange && <span><i className="td-swatch range" /> Khoảng khả năng cao (80%) ở mốc 7, 14 và 28 ngày</span>}
      </figcaption>
    </figure>
  );
}
