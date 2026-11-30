import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { SimulationResult } from "@/api/profit-simulation";
import { axisMoney } from "../sales/format";
import { niceTicks } from "../sales/chart-data";
import { curveMarkers, curveRows, type CurveMarker, type CurveRow } from "./charts";

const TONES: Record<CurveMarker["tone"], string> = { base: "#64748b", scenario: "#2563eb", even: "#16a34a", stock: "#d97706" };
const money = (value: number) => `${value.toLocaleString("vi-VN", { maximumFractionDigits: 0 })} ₫`;

function CurveTooltip({ active, payload, target }: { active?: boolean; payload?: Array<{ payload: CurveRow }>; target: number }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className="sl-tooltip">
      <p><strong>Bán {row.quantity.toLocaleString("vi-VN")} cái theo kịch bản</strong></p>
      <p className="sl-tooltip-value">{money(row.scenario)}</p>
      <p>{row.scenario >= target ? "Không thấp hơn" : "Thấp hơn"} lợi nhuận gộp hiện tại ({money(target)})</p>
    </div>
  );
}

/** Scenario gross profit as the quantity grows, against the profit the owner would make today; where the line reaches it is the break-even quantity. */
export function BreakEvenChart({ result, stock }: { result: SimulationResult; stock: number }) {
  const rows = curveRows(result);
  const markers = curveMarkers(result, stock);
  const target = Number(result.baseline.grossProfit);
  const last = rows[rows.length - 1].quantity;
  const ticks = niceTicks([...rows.map((row) => row.scenario), target]);
  const label = `Biểu đồ lợi nhuận gộp của kịch bản theo số lượng bán từ 0 đến ${last.toLocaleString("vi-VN")} cái, so với lợi nhuận gộp hiện tại ${money(target)}. ${markers.map((marker) => marker.label).join("; ")}.`;
  return (
    <div>
      <div aria-label={label} className="sl-chart-frame" role="img">
        <ResponsiveContainer height={300} initialDimension={{ width: 760, height: 300 }} width="100%">
          <LineChart accessibilityLayer={false} data={rows} margin={{ top: 12, right: 16, bottom: 4, left: 0 }}>
            <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
            <XAxis axisLine={{ stroke: "#cbd5e1" }} dataKey="quantity" domain={[0, last]} tick={{ fill: "#64748b", fontSize: 11 }} tickCount={6} tickFormatter={(value: number) => value.toLocaleString("vi-VN")} tickLine={false} type="number" />
            <YAxis axisLine={false} domain={[ticks[0], ticks[ticks.length - 1]]} tick={{ fill: "#64748b", fontSize: 11 }} tickFormatter={axisMoney} tickLine={false} ticks={ticks} width={56} />
            <Tooltip content={<CurveTooltip target={target} />} isAnimationActive={false} />
            <ReferenceLine stroke="#94a3b8" y={0} />
            <ReferenceLine stroke="#475569" strokeDasharray="6 4" strokeWidth={1.75} y={target} />
            {markers.map((marker) => <ReferenceLine key={marker.key} stroke={TONES[marker.tone]} strokeDasharray="4 3" strokeWidth={1.5} x={marker.quantity} />)}
            <Line dataKey="scenario" dot={false} isAnimationActive={false} name="Kịch bản" stroke="#2563eb" strokeWidth={2.5} type="linear" />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ul className="sim-legend">
        <li><i className="sl-swatch now" /> Lợi nhuận gộp của kịch bản theo số lượng bán</li>
        <li><i className="sl-swatch target" /> Lợi nhuận gộp hiện tại ({money(target)}): mức cần đạt</li>
        {markers.map((marker) => <li key={marker.key}><i className="sim-marker" style={{ borderColor: TONES[marker.tone] }} /> {marker.label}</li>)}
      </ul>
    </div>
  );
}
