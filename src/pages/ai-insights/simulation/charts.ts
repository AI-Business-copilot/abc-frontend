import type { SimulationResult } from "@/api/profit-simulation";
import { steps, type WaterfallStep } from "../sales/chart-data";
import { formatNumber } from "./scenario";

/** Baseline profit → what quantity, price/discount and cost each added or took away → scenario profit. */
export function bridgeSteps(result: SimulationResult): WaterfallStep[] {
  const { bridge } = result.analysis;
  const deltas = [
    { key: "quantity", label: "Số lượng bán", amount: Number(bridge.quantityEffect), detail: "Bán nhiều hay ít hơn, tính theo lãi mỗi cái hiện tại." },
    { key: "price", label: "Giá bán và giảm giá", amount: Number(bridge.priceEffect), detail: "Chênh lệch giá thực nhận mỗi cái, nhân với số lượng của kịch bản." },
    { key: "cost", label: "Giá vốn", amount: Number(bridge.costEffect), detail: "Chênh lệch giá vốn mỗi cái, nhân với số lượng của kịch bản." },
  ].filter((delta) => delta.amount !== 0);
  return steps(
    { label: "Lợi nhuận hiện tại", amount: Number(result.baseline.grossProfit) },
    deltas,
    { label: "Lợi nhuận kịch bản", amount: Number(result.scenario.grossProfit) },
  );
}

export type CurveRow = { quantity: number; scenario: number };
export type CurveMarker = { key: string; label: string; quantity: number; tone: "base" | "scenario" | "even" | "stock" };

export const curveRows = (result: SimulationResult): CurveRow[] =>
  result.analysis.curve.map((point) => ({ quantity: Number(point.quantity), scenario: Number(point.scenario) }));

/** Vertical reference lines: where the owner starts, what they typed, the break-even point and the stock on hand. */
export function curveMarkers(result: SimulationResult, stock: number): CurveMarker[] {
  const last = Number(result.analysis.curve[result.analysis.curve.length - 1].quantity);
  const markers: CurveMarker[] = [
    { key: "base", label: `Mốc hiện tại: ${formatNumber(result.baseline.inputs.quantity)}`, quantity: Number(result.baseline.inputs.quantity), tone: "base" },
    { key: "scenario", label: `Bạn dự kiến: ${formatNumber(result.scenario.inputs.quantity)}`, quantity: Number(result.scenario.inputs.quantity), tone: "scenario" },
  ];
  const even = result.analysis.breakeven;
  if (even.status === "REACHABLE") markers.push({ key: "even", label: `Hòa vốn: ${formatNumber(`${even.quantity}.00`)}`, quantity: Number(even.quantity), tone: "even" });
  if (stock > 0 && stock <= last) markers.push({ key: "stock", label: `Tồn có thể bán: ${stock.toLocaleString("vi-VN")}`, quantity: stock, tone: "stock" });
  return markers.filter((marker) => marker.quantity <= last);
}
