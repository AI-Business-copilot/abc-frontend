import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { WeekRow } from "../today/forecast-model";

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

function WeekTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: WeekRow }> }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className="td-tooltip">
      <strong>Tuần {row.label}</strong>
      <p><i className="td-swatch actual" /> Thực bán: <b>{fmt(row.actual)}</b></p>
      <p><i className="td-swatch forecast" /> Dự báo đang dùng: <b>{fmt(row.used)}</b></p>
      <p><i className="td-swatch usual" /> Thường lệ theo thứ: <b>{fmt(row.weekday)}</b></p>
      <p><i className="td-swatch line" /> Trung bình 28 ngày: <b>{fmt(row.mean28)}</b></p>
    </div>
  );
}

/** Each scored week of one product: what sold, as bars, against what each method said beforehand. */
export function BacktestWeeksChart({ rows }: { rows: WeekRow[] }) {
  if (!rows.length) return null;
  const label = `Biểu đồ ${rows.length} tuần gần nhất: ${rows.map((row) => `tuần ${row.label} thực bán ${fmt(row.actual)}, dự báo ${fmt(row.used)}`).join("; ")}.`;
  return (
    <figure className="td-chart">
      <div aria-label={label} className="td-chart-frame" role="img">
        <ResponsiveContainer height={240} initialDimension={{ width: 760, height: 240 }} width="100%">
          <ComposedChart accessibilityLayer={false} data={rows} margin={{ top: 16, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="label" tick={{ fill: "#5f6b7a", fontSize: 11 }} tickLine={false} />
            <YAxis allowDecimals={false} axisLine={false} domain={[0, "auto"]} tick={{ fill: "#5f6b7a", fontSize: 11 }} tickLine={false} width={34} />
            <Tooltip content={<WeekTooltip />} cursor={{ fill: "#e2e8f0", fillOpacity: 0.5 }} isAnimationActive={false} />
            <Bar dataKey="actual" fill="#3b82f6" isAnimationActive={false} maxBarSize={36} name="Thực bán" radius={[3, 3, 0, 0]} />
            <Line dataKey="used" dot={{ r: 4 }} isAnimationActive={false} name="Dự báo đang dùng" stroke="#ea580c" strokeWidth={2} type="linear" />
            <Line dataKey="weekday" dot={{ r: 3 }} isAnimationActive={false} name="Thường lệ theo thứ" stroke="#64748b" strokeDasharray="5 4" strokeWidth={1.5} type="linear" />
            <Line dataKey="mean28" dot={{ r: 3 }} isAnimationActive={false} name="Trung bình 28 ngày" stroke="#1e3a8a" strokeWidth={1.5} type="linear" />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="td-chart-legend">
        <span><i className="td-swatch actual" /> Thực bán 7 ngày</span>
        <span><i className="td-swatch forecast" /> Dự báo đang dùng, làm trước tuần đó</span>
        <span><i className="td-swatch usual" /> Mức bán thường lệ theo thứ</span>
        <span><i className="td-swatch line" /> Trung bình 28 ngày</span>
      </figcaption>
    </figure>
  );
}
