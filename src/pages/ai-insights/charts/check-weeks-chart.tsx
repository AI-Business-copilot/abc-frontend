import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/** One checked week: the forecast before the adjustments, after them (null when the chart has no adjusted week), and what sold. */
export interface CheckWeekBar { key: string; label: string; base: number; served: number | null; actual: number }

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

function WeekTooltip({ active, payload, unit, baseName }: { active?: boolean; payload?: Array<{ payload: CheckWeekBar }>; unit: string; baseName: string }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className="td-tooltip">
      <strong>Tuần {row.label}</strong>
      <p><i className="td-swatch raw" /> {baseName}: <b>{fmt(row.base)} {unit}</b></p>
      {row.served !== null && <p><i className="td-swatch forecast" /> Sau điều chỉnh: <b>{fmt(row.served)} {unit}</b></p>}
      <p><i className="td-swatch actual" /> Thực bán: <b>{fmt(row.actual)} {unit}</b></p>
    </div>
  );
}

/** The checked weeks side by side, oldest first: whether the adjustments brought the forecast nearer to what sold. */
export function CheckWeeksChart({ weeks, unit }: { weeks: readonly CheckWeekBar[]; unit: string }) {
  if (!weeks.length) return null;
  const adjusted = weeks.some((week) => week.served !== null);
  const baseName = adjusted ? "Dự báo gốc" : "Dự báo";
  const label = `Biểu đồ so sánh ${adjusted ? "dự báo gốc, dự báo sau điều chỉnh" : "dự báo"} và số thực bán của ${weeks.length} tuần được kiểm tra.`;
  return (
    <figure className="td-chart fc-weeks-chart">
      <div aria-label={label} className="td-chart-frame" role="img">
        <ResponsiveContainer height={200} initialDimension={{ width: 640, height: 200 }} width="100%">
          <BarChart accessibilityLayer={false} barCategoryGap="24%" barGap={2} data={[...weeks]} margin={{ top: 10, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="label" tick={{ fill: "#5f6b7a", fontSize: 11 }} tickLine={false} />
            <YAxis allowDecimals={false} axisLine={false} domain={[0, "auto"]} tick={{ fill: "#5f6b7a", fontSize: 11 }} tickLine={false} width={30} />
            <Tooltip content={<WeekTooltip baseName={baseName} unit={unit} />} cursor={{ fill: "#e2e8f0", fillOpacity: 0.5 }} isAnimationActive={false} />
            <Bar dataKey="base" fill="#cbd5e1" isAnimationActive={false} maxBarSize={20} name={baseName} radius={[4, 4, 0, 0]} />
            {adjusted && <Bar dataKey="served" fill="#fdba74" isAnimationActive={false} maxBarSize={20} name="Sau điều chỉnh" radius={[4, 4, 0, 0]} />}
            <Bar dataKey="actual" fill="#3b82f6" isAnimationActive={false} maxBarSize={20} name="Thực bán" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="td-chart-legend">
        <span><i className="td-swatch raw" /> {baseName}</span>
        {adjusted && <span><i className="td-swatch forecast" /> Sau điều chỉnh</span>}
        <span><i className="td-swatch actual" /> Thực bán</span>
      </figcaption>
    </figure>
  );
}
