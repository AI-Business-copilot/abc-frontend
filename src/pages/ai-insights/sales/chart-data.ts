import type { PerformanceProduct } from "@/api/product-performance";
import type { SalesResults, Trend } from "@/api/sales-results";
import { centsOf } from "./format";

export type TrendMetric = "netRevenue" | "grossProfit" | "unitsSold";
export type FlowMetric = "netRevenue" | "grossProfit";

export const METRIC_LABELS: Record<TrendMetric, string> = { netRevenue: "Doanh thu thuần", grossProfit: "Lợi nhuận gộp", unitsSold: "Số lượng bán" };

const value = (slice: Trend["points"][number]["current"], metric: TrendMetric) => (metric === "unitsSold" ? slice.unitsSold : Number(slice[metric]));
const short = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

export interface TrendRow {
  index: number;
  label: string;
  /** Solid line: complete days only. */
  current: number | null;
  /** Dashed line: the last complete point plus the unfinished one, so the gap is visible but not misleading. */
  currentDashed: number | null;
  previous: number;
  currentFrom: string; currentTo: string; previousFrom: string; previousTo: string;
  partial: boolean;
  days: number;
}

export function trendRows(trend: Trend, metric: TrendMetric): TrendRow[] {
  const lastComplete = trend.points.reduce((found, point, index) => (point.current.partial ? found : index), -1);
  return trend.points.map((point, index) => {
    const amount = value(point.current, metric);
    return {
      index: point.index,
      label: point.days > 1 ? `${short(point.current.from)}–${short(point.current.to)}` : short(point.current.from),
      current: point.current.partial ? null : amount,
      currentDashed: point.current.partial || index === lastComplete ? amount : null,
      previous: value(point.previous, metric),
      currentFrom: point.current.from, currentTo: point.current.to, previousFrom: point.previous.from, previousTo: point.previous.to,
      partial: point.current.partial,
      days: point.days,
    };
  });
}

export const sparkValues = (trend: Trend, metric: TrendMetric) => trend.points.map((point) => value(point.current, metric));

/** Round axis values (0, 1 tr, 2 tr, …) that cover every value, including negatives. */
export function niceTicks(values: number[], count = 5): number[] {
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  if (hi === lo) return [0, 1];
  const rough = (hi - lo) / (count - 1);
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * magnitude).find((candidate) => candidate >= rough) ?? 10 * magnitude;
  const start = Math.floor(lo / step) * step;
  const end = Math.ceil(hi / step) * step;
  return Array.from({ length: Math.round((end - start) / step) + 1 }, (_, index) => Number((start + index * step).toFixed(6)));
}

export interface WaterfallStep {
  key: string;
  label: string;
  kind: "total" | "up" | "down";
  /** The signed change for steps, the level for totals. */
  amount: number;
  /** [low, high] of the bar so negative levels draw correctly. */
  range: [number, number];
  detail?: string;
}

const money = (cents: bigint) => Number(cents) / 100;

export function steps(start: { label: string; amount: number }, deltas: Array<{ key: string; label: string; amount: number; detail?: string }>, end: { label: string; amount: number }): WaterfallStep[] {
  let level = start.amount;
  const rows: WaterfallStep[] = [{ key: "start", label: start.label, kind: "total", amount: start.amount, range: [Math.min(0, start.amount), Math.max(0, start.amount)] }];
  for (const delta of deltas) {
    const next = level + delta.amount;
    rows.push({ key: delta.key, label: delta.label, kind: delta.amount >= 0 ? "up" : "down", amount: delta.amount, detail: delta.detail, range: [Math.min(level, next), Math.max(level, next)] });
    level = next;
  }
  rows.push({ key: "end", label: end.label, kind: "total", amount: end.amount, range: [Math.min(0, end.amount), Math.max(0, end.amount)] });
  return rows;
}

/** Previous period → the products that raised it → the products that lowered it → the rest → this period. */
export function waterfallByProduct(items: PerformanceProduct[], totals: SalesResults["totals"], metric: FlowMetric, topN = 5): WaterfallStep[] {
  const change = (item: PerformanceProduct) => centsOf(item.changes[metric].difference);
  const ups = items.filter((item) => change(item) > 0n).sort((a, b) => (change(b) > change(a) ? 1 : -1));
  const downs = items.filter((item) => change(item) < 0n).sort((a, b) => (change(a) > change(b) ? 1 : -1));
  const shown = [...ups.slice(0, topN), ...downs.slice(0, topN)];
  const rest = items.filter((item) => !shown.includes(item));
  const restTotal = rest.reduce((sum, item) => sum + change(item), 0n);
  const deltas: Array<{ key: string; label: string; amount: number; detail?: string }> = shown.map((item) => ({ key: item.id, label: item.name, amount: money(change(item)) }));
  if (rest.length && restTotal !== 0n) deltas.push({ key: "rest", label: `Còn lại (${rest.length})`, amount: money(restTotal), detail: `${rest.length} sản phẩm khác` });
  return steps(
    { label: "Kỳ trước", amount: Number(totals.previous[metric]) },
    deltas,
    { label: "Kỳ này", amount: Number(totals.current[metric]) },
  );
}

/** The same change, split by money line: gross sales, discounts, refunds and cost. Impacts already carry their sign. */
export function waterfallByComponent(components: SalesResults["components"], totals: SalesResults["totals"], metric: FlowMetric): WaterfallStep[] {
  const impact = (key: keyof SalesResults["components"]) => Number(components[key].impact);
  const deltas = metric === "netRevenue"
    ? [{ key: "grossSales", label: "Tiền hàng", amount: impact("grossSales") }, { key: "discountAmount", label: "Giảm giá", amount: impact("discountAmount") }, { key: "refundAmount", label: "Hoàn tiền", amount: impact("refundAmount") }]
    : [{ key: "netRevenue", label: "Doanh thu thuần", amount: impact("netRevenue") }, { key: "netCogs", label: "Giá vốn", amount: impact("netCogs") }];
  return steps({ label: "Kỳ trước", amount: Number(totals.previous[metric]) }, deltas, { label: "Kỳ này", amount: Number(totals.current[metric]) });
}
