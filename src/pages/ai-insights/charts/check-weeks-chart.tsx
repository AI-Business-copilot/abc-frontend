import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/**
 * One checked week of Tab 3's block B: the forecast before the adjustments, after them, and what sold; a missing figure stays
 * null (no bar, never a 0). `note` says why the week is not in the main comparison, null when it is.
 */
export interface CheckWeekBar { key: string; label: string; base: number | null; served: number | null; actual: number | null; note: string | null }

const COLORS = { base: "#94A3B8", served: "#475569", actual: "#527E78" } as const;
const NAMES = { base: "Dự báo gốc", served: "Sau điều chỉnh", actual: "Thực bán" } as const;
const KEYS = ["base", "served", "actual"] as const;
const HEIGHT = 240;

const fmt = (value: number | null, unit: string) => (value === null ? "Chưa có số liệu" : `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ${unit}`);
const gap = (forecast: number | null, sold: number | null) => (forecast === null || sold === null ? null : Math.abs(forecast - sold));

function WeekTooltip({ active, payload, unit }: { active?: boolean; payload?: Array<{ payload: CheckWeekBar }>; unit: string }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  const before = gap(row.base, row.actual), after = gap(row.served, row.actual);
  return (
    <div className="td-tooltip">
      <strong>Tuần {row.label}</strong>
      {KEYS.map((key) => <p key={key}><i className="wc-swatch" style={{ background: COLORS[key] }} /> {NAMES[key]}: <b>{fmt(row[key], unit)}</b></p>)}
      {before !== null && after !== null && <p>Mức lệch: {fmt(before, unit)} → {fmt(after, unit)}</p>}
      {row.note && <p>{row.note}</p>}
    </div>
  );
}

/** The checked weeks side by side, oldest first, as grouped bars: the forecast before and after the adjustments, and what sold. */
export function CheckWeeksChart({ weeks, unit }: { weeks: readonly CheckWeekBar[]; unit: string }) {
  if (!weeks.length) return null;
  const label = `Biểu đồ cột so sánh dự báo gốc, dự báo sau điều chỉnh và số thực bán của ${weeks.length} tuần được kiểm tra, đơn vị ${unit}.`;
  return (
    <figure className="td-chart wc-chart">
      <div aria-label={label} className="td-chart-frame" role="img">
        <ResponsiveContainer height={HEIGHT} initialDimension={{ width: 640, height: HEIGHT }} width="100%">
          <BarChart accessibilityLayer={false} barCategoryGap="24%" barGap={2} data={[...weeks]} margin={{ top: 10, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="label" tick={{ fill: "#475569", fontSize: 12 }} tickLine={false} />
            <YAxis allowDecimals={false} axisLine={false} domain={[0, "auto"]} tick={{ fill: "#475569", fontSize: 12 }} tickLine={false} width={34} />
            <Tooltip content={<WeekTooltip unit={unit} />} cursor={{ fill: "#e2e8f0", fillOpacity: 0.5 }} isAnimationActive={false} />
            {KEYS.map((key) => <Bar dataKey={key} fill={COLORS[key]} isAnimationActive={false} key={key} maxBarSize={20} name={NAMES[key]} radius={[4, 4, 0, 0]} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="td-chart-legend">
        {KEYS.map((key) => <span key={key}><i className="wc-swatch" style={{ background: COLORS[key] }} /> {NAMES[key]}</span>)}
        <span>Đơn vị: {unit}</span>
      </figcaption>
    </figure>
  );
}
