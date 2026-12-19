import type { BehaviourDimension, ForecastDetail, ForecastFactors, ProductSegment, Reaction } from "@/api/ai-insights";
import { demandSummary } from "../charts/chart-utils";
import { EVENT_NAMES } from "../charts/forecast-explain";
import { shopToday } from "../hide-utils";
import type { CheckSummary } from "../replenishment/forecast-check";
import { buildDemandPlan, periodText } from "./demand-table";
import { forecastTrust } from "./stock-summary";
import type { EvidenceTone } from "./stock-evidence";

/**
 * The first layer of the "Dự báo & AI" tab, in plain words: how much will sell, why, how far to trust it and what the system
 * learned from the shop. Numbers the owner should catch first are marked `**…**`.
 */

const units = (value: number, unit: string) => `${value.toLocaleString("vi-VN", { maximumFractionDigits: value < 1 ? 2 : 1 })} ${unit}`;
const whole = (value: number, unit: string) => `${Math.round(value).toLocaleString("vi-VN")} ${unit}`;
const pct = (value: number) => `${Math.round(Math.abs(value) * 100)}%`;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const shortDate = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** What sold lately and what is expected over the next 14 days, against the usual sales, with the likely range. */
export function salesOutlook(detail: ForecastDetail | null, unit = "cái"): string {
  if (!detail) return "Chưa có số liệu dự báo cho mặt hàng này. Hệ thống cần thêm thời gian bán để dự báo.";
  const recent = demandSummary(detail.history, null);
  const past = recent.days > 0
    ? `${recent.days} ngày qua bán **${whole(recent.total, unit)}**${recent.average !== null ? ` (khoảng ${units(recent.average, unit)} mỗi ngày)` : ""}.`
    : "Chưa có số bán gần đây.";
  if (detail.status !== "OK") return `${past} Chưa đủ số liệu bán để dự báo các ngày tới.`;
  const plan = buildDemandPlan(detail);
  const row = plan?.rows.find((item) => item.key === "d14");
  if (!row) return past;
  const versus = !row.versus ? ""
    : row.versus.kind === "EQUAL" ? ", ngang mức bình thường"
      : `, **${row.versus.kind === "HIGHER" ? "nhiều" : "ít"} hơn bình thường**${row.versus.share !== null ? ` khoảng ${pct(row.versus.share)}` : ""}`;
  const range = row.low !== null && row.high !== null && row.high > row.low ? `; thường sẽ bán từ ${whole(row.low, unit)} đến ${whole(row.high, unit)}` : "";
  const closed = plan && plan.closed.length
    ? ` Cửa hàng nghỉ ${plan.closed.map((period) => periodText(period.from, period.to)).join(", ")} nên những ngày đó không bán.`
    : "";
  // The per-day figure is the one the alert tab says, so both tabs name the same pace.
  const perDay = row.expected > 0 ? ` (khoảng ${units(row.expected / 14, unit)} mỗi ngày)` : "";
  return `${past} 14 ngày tới dự kiến bán khoảng **${whole(row.expected, unit)}**${perDay}${versus}${range}.${closed}`;
}

const FALLBACK_REASONS: Record<string, string> = {
  FEW_CLEAN_DAYS: "Gần đây mặt hàng hết hàng hoặc nghỉ bán nhiều ngày, nên hệ thống dự báo theo mức bán trung bình gần đây.",
  LOW_VOLUME: "Mặt hàng bán ít nên hệ thống dự báo theo mức bán trung bình gần đây.",
  CALENDAR_UNSUPPORTED: "Khoảng thời gian dự báo nằm ngoài lịch ngày lễ hệ thống biết, nên dự báo theo mức bán trung bình gần đây.",
  BACKTEST_WORSE: "Mấy tuần gần đây cách tính trung bình dự báo sát hơn mô hình AI ở mặt hàng này, nên hệ thống dùng mức bán trung bình.",
};

/** Up to three reasons the forecast is what it is, the biggest first, in plain words. */
export function forecastReasons(detail: ForecastDetail | null, today: string = shopToday()): string[] {
  const details = detail?.status === "OK" ? detail.forecast.details : undefined;
  if (!details) return [];
  const reasons: Array<{ text: string; weight: number }> = [];
  if (details.selectionReason !== "MODEL") reasons.push({ text: FALLBACK_REASONS[details.selectionReason], weight: 10 });
  const more = (effect: number) => `${effect >= 0 ? "nhiều" : "ít"} hơn khoảng ${pct(effect)}`;
  for (const driver of details.drivers) {
    if (Math.abs(driver.effect) < 0.03) continue;
    if (driver.key === "promotion") {
      const depth = driver.maxDiscount ? ` giảm tới ${pct(driver.maxDiscount)}` : "";
      const span = driver.daysIn14 ? ` trong ${driver.daysIn14} ngày tới` : " sắp tới";
      reasons.push({ text: `Có khuyến mãi${depth}${span} nên sẽ bán ${more(driver.effect)}.`, weight: Math.abs(driver.effect) });
    } else if (driver.key === "events") {
      const next = details.events
        .filter((event) => event.date && daysBetween(today, event.date) >= 0)
        .sort((a, b) => a.date.localeCompare(b.date))[0];
      const name = next ? `${EVENT_NAMES[next.id] ?? next.id} (${shortDate(next.date)})` : "dịp lễ";
      reasons.push({ text: `Sắp tới ${name} nên sẽ bán ${more(driver.effect)}.`, weight: Math.abs(driver.effect) });
    } else if (driver.key === "closure") {
      reasons.push({ text: `Cửa hàng nghỉ vài ngày nên sẽ bán ${more(driver.effect)}.`, weight: Math.abs(driver.effect) });
    }
  }
  const correction = details.correction;
  if (correction?.reason === "APPLIED" && Math.abs(correction.scale - 1) >= 0.03) {
    const up = correction.scale > 1;
    reasons.push({ text: `Mấy tuần gần đây bán ${up ? "nhiều" : "ít"} hơn dự báo nên hệ thống đã chỉnh ${up ? "tăng" : "giảm"} khoảng ${pct(correction.scale - 1)}.`, weight: Math.abs(correction.scale - 1) });
  }
  if (details.adjustments && details.factorMultipliers?.some((value) => Math.abs(value - 1) > 0.005)) {
    reasons.push({ text: "Đã tính thêm thói quen mua của khách ở cửa hàng bạn, học từ những lần bán trước.", weight: 0.02 });
  }
  if (!reasons.length) return ["Không có khuyến mãi hay dịp lễ nào đáng kể, nên dự báo theo mức bán bình thường."];
  return reasons.sort((a, b) => b.weight - a.weight).slice(0, 3).map((reason) => reason.text);
}

/**
 * Whether the forecast can be trusted, in one verdict: the level (the same as on the alert tab), how far recent forecasts
 * were from what sold, and what holds it back.
 */
export function trustVerdict(detail: ForecastDetail | null, check: CheckSummary | null, loading = false): { tone: EvidenceTone; text: string } {
  const trust = forecastTrust(detail, {}, loading);
  if (loading) return { tone: trust.tone, text: "Đang kiểm tra dự báo…" };
  if (trust.tone === "missing") return { tone: "missing", text: "Chưa có dự báo cho mặt hàng này nên chưa đánh giá được." };
  const backtest = detail?.forecast.details?.backtest;
  const miss = check ? { error: check.errorPct / 100, bias: check.biasPct / 100, weeks: check.count }
    : backtest && backtest.count >= 2 && typeof backtest.model?.wape === "number" ? { error: backtest.model.wape, bias: backtest.model.bias ?? 0, weeks: backtest.count } : null;
  const lean = miss && Math.abs(miss.bias) >= 0.05 ? `, thường ${miss.bias > 0 ? "dự báo hơi cao" : "dự báo hơi thấp"}` : "";
  const past = miss ? ` ${miss.weeks} tuần gần đây dự báo lệch so với thực bán khoảng **${pct(miss.error)}**${lean}.` : " Chưa có đủ tuần đã qua để so với số thực bán.";
  const holds = trust.reasons.length ? ` Lưu ý: ${trust.reasons.join(" ")}` : "";
  return { tone: trust.tone, text: `**${capital(trust.label)}**.${past}${holds}` };
}

const DIMENSION_PHRASES: Record<BehaviourDimension, string> = {
  PROMOTION: "khi có khuyến mãi", tet: "dịp Tết", gift: "những dịp tặng quà", shopping_day: "những ngày hội mua sắm", school: "mùa tựu trường",
};
const REACTIONS: Record<Reaction, string> = { STRONG_UP: "bán tăng mạnh", UP: "bán tăng nhẹ", FLAT: "bán gần như không đổi", DOWN: "bán giảm" };

/**
 * What the system learned from the shop, for this product and overall: how the product reacts to promotions and occasions
 * (its own history first, its category's otherwise) and how many of the shop's factors are in use.
 */
export function learnedLines(factors: ForecastFactors | null | undefined, variantId: string, inUse: number): string[] {
  const lines: string[] = [];
  const behaviour = factors?.behaviour?.[variantId] as Partial<Record<BehaviourDimension, ProductSegment>> | undefined;
  for (const dimension of ["PROMOTION", "gift", "shopping_day", "tet", "school"] as const) {
    const item = behaviour?.[dimension];
    if (!item?.reaction) continue;
    if (item.source === "OWN_HISTORY") {
      const lift = item.lift !== null && item.reaction !== "FLAT" ? ` (khoảng ${item.lift >= 1 ? "+" : "−"}${pct(item.lift - 1)})` : "";
      lines.push(`${capital(DIMENSION_PHRASES[dimension])}, mặt hàng này ${REACTIONS[item.reaction]}${lift}.`);
    } else if (item.source === "CATEGORY") {
      lines.push(`${capital(DIMENSION_PHRASES[dimension])}, các mặt hàng cùng loại ${REACTIONS[item.reaction]}; hệ thống tạm tính mặt hàng này giống vậy.`);
    }
  }
  lines.push(inUse > 0
    ? `Hệ thống đang dùng **${inUse} điều** học được từ số bán của cửa hàng bạn để chỉnh dự báo.`
    : "Hệ thống vẫn đang theo dõi số bán của cửa hàng bạn, chưa có điều gì đủ chắc để chỉnh dự báo.");
  return lines.slice(0, 4);
}
