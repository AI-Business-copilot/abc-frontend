import { Bar, BarChart, CartesianGrid, Cell, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { WaterfallStep } from "./chart-data";
import { axisMoney } from "./format";

const COLORS = { total: "#475569", up: "#16a34a", down: "#dc2626" } as const;
const clip = (text: string) => (text.length > 24 ? `${text.slice(0, 23)}…` : text);
const signed = (step: WaterfallStep) => (step.kind === "total" ? axisMoney(step.amount) : `${step.amount >= 0 ? "+" : ""}${axisMoney(step.amount)}`);
const full = (value: number) => `${value.toLocaleString("vi-VN", { maximumFractionDigits: 0 })} ₫`;

function StepTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: WaterfallStep }> }) {
  const step = active ? payload?.[0]?.payload : undefined;
  if (!step) return null;
  return (
    <div className="sl-tooltip">
      <p><strong>{step.label}</strong></p>
      <p className="sl-tooltip-value">{step.kind === "total" ? full(step.amount) : `${step.amount >= 0 ? "+" : "-"}${full(Math.abs(step.amount))}`}</p>
      {step.detail && <p className="sl-tooltip-note">{step.detail}</p>}
    </div>
  );
}

/** A bridge from the previous period's level to this period's, one bar per contributor. */
export function WaterfallChart({ steps, label }: { steps: WaterfallStep[]; label: string }) {
  if (steps.length < 2) return null;
  const height = steps.length * 36 + 40;
  return (
    <div aria-label={label} className="sl-chart-frame" role="img">
      <ResponsiveContainer height={height} initialDimension={{ width: 760, height }} width="100%">
        <BarChart accessibilityLayer={false} data={steps} layout="vertical" margin={{ top: 4, right: 70, bottom: 0, left: 0 }}>
          <CartesianGrid horizontal={false} stroke="#e2e8f0" strokeDasharray="3 3" />
          <XAxis axisLine={{ stroke: "#cbd5e1" }} tick={{ fill: "#5f6b7a", fontSize: 11 }} tickFormatter={axisMoney} tickLine={false} type="number" />
          <YAxis axisLine={false} dataKey="label" tick={{ fill: "#334155", fontSize: 12 }} tickFormatter={clip} tickLine={false} type="category" width={150} />
          <Tooltip content={<StepTooltip />} cursor={{ fill: "#f1f5f9" }} isAnimationActive={false} />
          <ReferenceLine stroke="#94a3b8" x={0} />
          <Bar barSize={20} dataKey="range" isAnimationActive={false} radius={3}>
            {steps.map((step) => <Cell fill={COLORS[step.kind]} key={step.key} />)}
            <LabelList content={(props) => {
              const { x, y, width, height: barHeight, index } = props as { x: number; y: number; width: number; height: number; index: number };
              const step = steps[index];
              if (!step) return null;
              return <text fill="#0f172a" fontSize={11} fontWeight={700} x={x + width + 6} y={y + barHeight / 2 + 4}>{signed(step)}</text>;
            }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
