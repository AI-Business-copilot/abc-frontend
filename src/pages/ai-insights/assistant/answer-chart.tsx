import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { AnswerV2 } from "@/api/assistant";
import { axisMoney, dong } from "./format";

const value = (unit: "money" | "number", number: number) => (unit === "money" ? dong(number) : number.toLocaleString("vi-VN"));

/** One small chart for answers that have a shape over time or over the hours of the day. */
export function AnswerChart({ chart }: { chart: NonNullable<AnswerV2["chart"]> }) {
  const { points, unit, kind } = chart;
  if (!points.length) return null;
  const compare = points.some((point) => point.compare !== undefined);
  const summary = `${chart.title}: ${points.map((point) => `${point.label} ${value(unit, point.value)}`).join("; ")}.`;
  const axis = { axisLine: { stroke: "#cbd5e1" }, tick: { fill: "#64748b", fontSize: 11 }, tickLine: false } as const;
  const format = (number: number) => (unit === "money" ? axisMoney(number) : number.toLocaleString("vi-VN"));
  const tooltip = <Tooltip formatter={(number, name) => [value(unit, Number(number)), name === "compare" ? chart.compareLabel ?? "Kỳ trước" : chart.title]} isAnimationActive={false} />;
  return (
    <figure className="qa-chart">
      <figcaption>{chart.title}</figcaption>
      <div aria-label={summary} role="img">
        <ResponsiveContainer height={220} initialDimension={{ width: 640, height: 220 }} width="100%">
          {kind === "bars" ? (
            <BarChart accessibilityLayer={false} data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" {...axis} />
              <YAxis axisLine={false} tick={axis.tick} tickFormatter={format} tickLine={false} width={48} />
              {tooltip}
              <Bar dataKey="value" fill="#2563eb" isAnimationActive={false} radius={[3, 3, 0, 0]} />
            </BarChart>
          ) : (
            <LineChart accessibilityLayer={false} data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" interval={Math.max(0, Math.ceil(points.length / 8) - 1)} {...axis} />
              <YAxis axisLine={false} tick={axis.tick} tickFormatter={format} tickLine={false} width={52} />
              {tooltip}
              {compare && <Line dataKey="compare" dot={false} isAnimationActive={false} stroke="#94a3b8" strokeDasharray="5 4" strokeWidth={2} type="monotone" />}
              <Line dataKey="value" dot={points.length <= 31 ? { r: 2.5, fill: "#2563eb" } : false} isAnimationActive={false} stroke="#2563eb" strokeWidth={2.5} type="monotone" />
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
      {compare && <p className="qa-chart-legend"><i className="qa-line" /> Kỳ này <i className="qa-line before" /> {chart.compareLabel ?? "Kỳ trước"}</p>}
    </figure>
  );
}
