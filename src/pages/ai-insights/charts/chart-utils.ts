import type { FindingInput } from "../today/describe-finding";

export type ChartMarker = { day: string; label: string; tone: "bad" | "good" | "info" };
export type DemandPoint = { day: string; units: number };
export type DemandForecast = { d7: number; d14: number; d28: number; daily?: number[] };

export const HISTORY_DAYS = 28;
export const FORECAST_DAYS = 28;

/**
 * Per-day forecast when the service provides one; otherwise forecast totals cover days 1–7, 8–14 and 15–28,
 * so each day gets the average of its segment (not a per-day prediction).
 */
export function forecastDays(forecast: DemandForecast) {
  if (forecast.daily?.length === FORECAST_DAYS) return forecast.daily;
  return Array.from({ length: FORECAST_DAYS }, (_, index) =>
    index < 7 ? forecast.d7 / 7 : index < 14 ? (forecast.d14 - forecast.d7) / 7 : (forecast.d28 - forecast.d14) / 14);
}

export function demandSummary(history: DemandPoint[], forecast: DemandForecast | null) {
  const recent = history.slice(-HISTORY_DAYS);
  const total = recent.reduce((sum, point) => sum + point.units, 0);
  return {
    days: recent.length,
    total,
    average: recent.length ? total / recent.length : null,
    next7: forecast ? forecast.d7 : null,
    next28: forecast ? forecast.d28 : null,
  };
}

/** Trailing average that only starts once a full window exists, so the first points are not misleading. */
export function movingAverage(values: number[], window = 7) {
  return values.map((_, index) => index + 1 < window ? null : values.slice(index + 1 - window, index + 1).reduce((sum, value) => sum + value, 0) / window);
}

export function addDays(day: string, offset: number) {
  const value = new Date(`${day}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
}

const num = (metrics: Record<string, unknown>, key: string) => {
  const value = metrics[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

/**
 * Vertical markers that tie a finding to the sales chart. Offsets in the metrics count from the analysis day,
 * which is the day after the last complete sales day (`asOf`).
 */
export function findingMarkers(finding: Pick<FindingInput, "type" | "metrics" | "lotNumber">, asOf: string | null): ChartMarker[] {
  if (!asOf) return [];
  const at = (offset: number) => addDays(asOf, 1 + offset);
  const m = finding.metrics;
  const markers: ChartMarker[] = [];
  if (finding.type === "STOCKOUT_RISK") {
    const out = num(m, "stockoutInDays");
    const restock = num(m, "restockInDays");
    if (out !== null && out > 0) markers.push({ day: at(out), label: "Dự kiến hết hàng", tone: "bad" });
    if (restock !== null) markers.push({ day: at(restock), label: m.restockSource === "OPEN_PO" ? "Hàng về (đơn đang đặt)" : "Hàng về (ước tính)", tone: "good" });
  } else if (finding.type === "LOW_STOCK") {
    const lead = num(m, "leadTimeDays");
    if (lead !== null && lead > 0) markers.push({ day: at(lead), label: "Hàng về nếu đặt hôm nay", tone: "info" });
  } else if (finding.type === "EXPIRATION_RISK") {
    const days = num(m, "daysToExpiry");
    if (days !== null && days >= 0) markers.push({ day: at(days), label: finding.lotNumber ? `Hết hạn lô ${finding.lotNumber}` : "Hết hạn lô", tone: "bad" });
  }
  return markers;
}
