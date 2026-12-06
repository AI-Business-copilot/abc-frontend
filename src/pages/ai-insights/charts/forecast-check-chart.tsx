import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { CheckWeek } from "../replenishment/forecast-check";

const shortDate = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

type Row = { key: string; label: string; period: string; raw: number; corrected: number | null; actual: number | null; note: string };

export function buildCheckRows(weeks: readonly CheckWeek[]): Row[] {
  return weeks.map((week) => ({
    key: week.key,
    label: shortDate(week.from),
    period: `${shortDate(week.from)} – ${shortDate(week.to)}`,
    raw: week.raw,
    corrected: week.scale !== 1 ? week.predicted : null,
    actual: week.status === "COMPARABLE" || week.status === "STOCKOUT" ? week.actual : null,
    note: week.status === "STOCKOUT" ? "Hết hàng giữa kỳ, số bán không phản ánh nhu cầu" : "",
  }));
}

function CheckTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: Row }> }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className="td-tooltip">
      <strong>Tuần {row.period}</strong>
      <p><i className="td-swatch raw" /> Dự báo gốc: <b>{fmt(row.raw)}</b></p>
      {row.corrected !== null && <p><i className="td-swatch forecast" /> Dự báo đã điều chỉnh: <b>{fmt(row.corrected)}</b></p>}
      {row.actual !== null ? <p><i className="td-swatch actual" /> Thực bán: <b>{fmt(row.actual)}</b></p> : <p className="td-tooltip-note">Chưa có số thực bán so sánh được</p>}
      {row.note && <p className="td-tooltip-note">{row.note}</p>}
    </div>
  );
}

/** Each past week with what the model said, what the forecast became after its correction (when it had one) and what sold. */
export function ForecastCheckChart({ weeks }: { weeks: readonly CheckWeek[] }) {
  const rows = buildCheckRows(weeks);
  if (!rows.length) return null;
  const adjusted = rows.some((row) => row.corrected !== null);
  const label = `Biểu đồ đối chiếu dự báo 7 ngày với thực bán của ${rows.length} tuần gần đây.`;
  return (
    <figure className="td-chart">
      <div aria-label={label} className="td-chart-frame" role="img">
        <ResponsiveContainer height={240} initialDimension={{ width: 760, height: 240 }} width="100%">
          <BarChart accessibilityLayer={false} barCategoryGap="22%" data={rows} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="label" tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} />
            <YAxis allowDecimals={false} axisLine={false} domain={[0, "auto"]} tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} width={34} />
            <Tooltip content={<CheckTooltip />} cursor={{ fill: "#e2e8f0", fillOpacity: 0.5 }} isAnimationActive={false} />
            <Bar dataKey="raw" fill="#cbd5e1" isAnimationActive={false} maxBarSize={22} name="Dự báo gốc" radius={[2, 2, 0, 0]} />
            {adjusted && <Bar dataKey="corrected" fill="#fdba74" isAnimationActive={false} maxBarSize={22} name="Dự báo đã điều chỉnh" radius={[2, 2, 0, 0]} stroke="#ea580c" strokeDasharray="2 2" strokeWidth={0.8} />}
            <Bar dataKey="actual" fill="#3b82f6" isAnimationActive={false} maxBarSize={22} name="Thực bán" radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="td-chart-legend">
        <span><i className="td-swatch raw" /> Dự báo gốc của mô hình</span>
        {adjusted && <span><i className="td-swatch forecast" /> Dự báo sau khi điều chỉnh</span>}
        <span><i className="td-swatch actual" /> Thực bán trong tuần đó</span>
      </figcaption>
    </figure>
  );
}
