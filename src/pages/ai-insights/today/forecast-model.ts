import type { BacktestWeek, ComparedMethod, ForecastDetail, ForecastDetails } from "@/api/ai-insights";
import { METHOD_LABELS } from "../replenishment/forecast-methods";
import { addDays } from "../charts/chart-utils";
import { buildDemandPlan, versusText } from "./demand-table";

/** Read pieces of one product's forecast for the "Dự báo & mô hình AI" tab and the one-line summary of the alert tab. */

type Backtest = NonNullable<ForecastDetails["backtest"]>;

const percent = (value: number) => `${Math.round(Math.abs(value) * 100)}%`;
const count = (value: number) => Math.round(value).toLocaleString("vi-VN");
const shortDate = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

export const CONFIDENCE_LABELS = { HIGH: "tương đối chắc", MEDIUM: "vừa phải", LOW: "còn thấp" } as const;

/** One line for the alert tab: the next 14 days against the usual sales, and how sure the forecast is. Null without one. */
export function forecastHeadline(detail: ForecastDetail | null): string | null {
  if (!detail || detail.status !== "OK") return null;
  const row = buildDemandPlan(detail)?.rows.find((item) => item.key === "d14");
  if (!row) return null;
  const usual = row.reference === null || !row.versus ? "" : ` (mức bán thường lệ ${count(row.reference)}, ${versusText(row.versus).replace("dự báo ", "")})`;
  const level = detail.forecast.confidence;
  return `Dự kiến bán ${count(row.expected)} sản phẩm trong 14 ngày tới${usual}. Độ chắc chắn: ${level ? CONFIDENCE_LABELS[level] : "chưa đánh giá được"}.`;
}

export interface MethodRow { method: ComparedMethod; label: string; wape: number; bias: number; inUse: boolean; best: boolean }

/**
 * Every method scored on the same past weeks of this product, best first. The row in use is the forecast as served when it
 * was scored, else the model or the 28-day mean, whichever the product is forecast with. Null without scores to compare.
 */
export function productMethodRows(backtest: Backtest | null | undefined, selectionReason: ForecastDetails["selectionReason"]): MethodRow[] | null {
  if (!backtest || backtest.count < 1 || !backtest.simple) return null;
  const served = backtest.served && backtest.served.wape !== null && backtest.served.bias !== null ? backtest.served : null;
  const candidates: Array<[ComparedMethod, { wape: number | null; bias?: number | null } | null | undefined]> = [
    ["SERVED", served], ["MODEL", backtest.model], ["MEAN_28", backtest.mean28 as { wape: number | null; bias?: number | null } | null],
    ["WEEKDAY_MEAN", backtest.simple.weekday], ["SES", backtest.simple.ses], ["CROSTON_SBA", backtest.simple.croston],
  ];
  const inUse: ComparedMethod = served ? "SERVED" : selectionReason === "MODEL" ? "MODEL" : "MEAN_28";
  const rows = candidates
    .filter((entry): entry is [ComparedMethod, { wape: number; bias?: number | null }] => !!entry[1] && typeof entry[1].wape === "number")
    .map(([method, score]) => ({
      method, wape: score.wape, bias: typeof score.bias === "number" ? score.bias : 0, inUse: method === inUse, best: false,
      label: method === "MODEL" && served ? "Mô hình AI gốc (chưa áp yếu tố riêng)" : METHOD_LABELS[method],
    }))
    .sort((a, b) => a.wape - b.wape);
  if (rows.length < 2) return null;
  rows[0].best = true;
  return rows;
}

/** What the rows say, honestly: the forecast in use against the best simple method of this product, with how little it rests on. */
export function productMethodSummary(rows: MethodRow[], weeks: number): string {
  const used = rows.find((row) => row.inUse);
  const rival = rows.find((row) => row.method !== "SERVED" && row.method !== "MODEL" && !row.inUse);
  const few = weeks < 3 ? ` Mới có ${weeks} tuần nên chỉ để tham khảo.` : "";
  if (!used || !rival) return `Đối chiếu trên ${weeks} tuần gần nhất của sản phẩm này.${few}`;
  const gap = rival.wape - used.wape;
  const verdict = Math.abs(gap) <= 0.02
    ? `tương đương ${rival.label.toLowerCase()} (${percent(rival.wape)})`
    : gap > 0
      ? `sát hơn ${rival.label.toLowerCase()} (${percent(rival.wape)})`
      : `kém hơn ${rival.label.toLowerCase()} (${percent(rival.wape)})`;
  return `Trên ${weeks} tuần gần nhất của sản phẩm này, dự báo đang dùng lệch ${percent(used.wape)} tổng số bán, ${verdict}.${few}`;
}

export interface WeekRow { key: string; label: string; actual: number; used: number; weekday: number; mean28: number }

/** The scored weeks oldest first, for the chart: what sold against the forecast in use and two simple methods. */
export function weekRows(weeks: BacktestWeek[] | undefined, selectionReason: ForecastDetails["selectionReason"]): WeekRow[] {
  if (!weeks?.length) return [];
  return [...weeks].reverse().map((week) => ({
    key: week.asOf,
    label: `${shortDate(addDays(week.asOf, 1))}–${shortDate(addDays(week.asOf, 7))}`,
    actual: week.actual,
    used: week.served ?? (selectionReason === "MODEL" ? week.model : week.mean28),
    weekday: week.weekday,
    mean28: week.mean28,
  }));
}

export interface CumulativeRow { day: number; date: string; forecast: number; usual: number | null; low: number | null; high: number | null }

/** Sales added up day by day over the 28 days ahead, with the calibrated 80% range where it is known: at day 7, 14 and 28. */
export function cumulativeRows(detail: ForecastDetail | null): CumulativeRow[] {
  if (!detail || detail.status !== "OK" || !detail.asOf) return [];
  const daily = detail.forecast.dailyRates;
  if (!daily || daily.length < 28) return [];
  const usual = detail.forecast.details?.reference?.daily ?? null;
  const band = detail.forecast.details?.quantiles ?? null;
  let total = 0, usualTotal = 0;
  return daily.slice(0, 28).map((value, index) => {
    total += value;
    if (usual) usualTotal += usual[index] ?? 0;
    const day = index + 1;
    const key = day === 7 ? "d7" : day === 14 ? "d14" : day === 28 ? "d28" : null;
    return {
      day, date: addDays(detail.asOf!, day), forecast: total, usual: usual ? usualTotal : null,
      low: key && band ? band[key].p10 : null, high: key && band ? band[key].p90 : null,
    };
  });
}

const DRIVER_NAMES: Record<string, string> = { promotion: "Khuyến mãi sắp tới (14 ngày)", events: "Ngày lễ, sự kiện (28 ngày)", closure: "Ngày cửa hàng nghỉ (28 ngày)" };

/** How much each factor moved the forecast, for bars: positive pushes it up. */
export function driverBars(details: ForecastDetails | undefined): Array<{ key: string; label: string; effect: number }> {
  return (details?.drivers ?? []).filter((driver) => DRIVER_NAMES[driver.key]).map((driver) => ({ key: driver.key, label: DRIVER_NAMES[driver.key], effect: driver.effect }));
}

/** The days the shop's own factors moved, each with its multiplier; empty when none did. */
export function factorDays(detail: ForecastDetail | null): Array<{ date: string; value: number }> {
  const values = detail?.forecast.details?.factorMultipliers;
  if (!detail?.asOf || !values?.some((value) => Math.abs(value - 1) > 0.005)) return [];
  return values.slice(0, 28).map((value, index) => ({ date: addDays(detail.asOf!, index + 1), value }));
}

const SOURCE_LABELS: Record<NonNullable<ForecastDetails["modelCategory"]>["source"], string> = {
  PRODUCT_NAME: "nhận ra từ tên sản phẩm", CATEGORY: "nhận ra từ danh mục", SECTOR_ONLY: "chỉ nhận ra ngành hàng", UNKNOWN: "chưa nhận ra",
};
const CATEGORY_LABELS: Record<string, string> = {
  ao_thun: "Áo thun", ao_khoac: "Áo khoác", quan_jean: "Quần jean", vay_dam: "Váy, đầm", phu_kien: "Phụ kiện",
  cham_soc_da: "Chăm sóc da", trang_diem: "Trang điểm", nuoc_hoa_qua_tang: "Nước hoa, quà tặng",
};
const SECTOR_LABELS = { fashion: "thời trang", cosmetics: "mỹ phẩm" } as const;
const WARNING_LABELS: Record<string, string> = {
  PROMOTION_DEPTH_CLIPPED: "Mức giảm giá dự kiến sâu hơn mức mô hình từng học; dự báo tính ở mức sâu nhất đã học.",
  FALLBACK_INTERVALS_APPROXIMATE: "Khoảng dự báo của cách tính trung bình chỉ là ước lượng gần đúng.",
};

export interface Fact { label: string; value: string }

/** Which model forecasts this product and why, and how sure it is: plain facts for the owner. */
export function modelFacts(detail: ForecastDetail): Fact[] {
  const { forecast } = detail;
  const details = forecast.details;
  const byModel = details ? details.selectionReason === "MODEL" : forecast.model === "LIGHTGBM_V2";
  const facts: Fact[] = [
    { label: "Cách dự báo", value: byModel ? "Mô hình AI (LightGBM) học từ dữ liệu bán của nhiều cửa hàng mô phỏng" : "Mức bán trung bình 28 ngày gần nhất" },
  ];
  const band = details?.quantiles?.d14;
  const width = band && forecast.totals.d14 > 0 ? (band.p90 - band.p10) / forecast.totals.d14 : null;
  facts.push({
    label: "Độ chắc chắn",
    value: `${forecast.confidence ? CONFIDENCE_LABELS[forecast.confidence] : "chưa đánh giá được"}${width === null ? "" : ` · khoảng 80% của 14 ngày tới rộng bằng ${percent(width)} số dự báo`}`,
  });
  facts.push({ label: "Lịch sử dùng để dự báo", value: `${forecast.seriesDays.toLocaleString("vi-VN")} ngày bán` });
  const match = details?.modelCategory;
  if (match) {
    const group = match.category ? CATEGORY_LABELS[match.category] : match.sector ? `ngành ${SECTOR_LABELS[match.sector]}` : "không rõ nhóm";
    facts.push({ label: "Nhóm hàng mô hình hiểu", value: `${group} (${SOURCE_LABELS[match.source]})` });
  }
  if (details?.correction) {
    facts.push({ label: "Chỉnh mức theo lần trước", value: details.correction.reason === "APPLIED" ? `nhân ${details.correction.scale.toLocaleString("vi-VN")} (dựa trên ${details.correction.windows} tuần)` : "không chỉnh" });
  }
  return facts;
}

/** The technical side, folded away: versions, the day the data ends, and what the service warned about. */
export function technicalFacts(detail: ForecastDetail): Fact[] {
  const { forecast } = detail;
  const facts: Fact[] = [];
  if (detail.asOf) facts.push({ label: "Dữ liệu bán tính đến", value: detail.asOf.split("-").reverse().join("/") });
  if (forecast.model) facts.push({ label: "Mã cách dự báo", value: forecast.model });
  if (forecast.modelVersion) facts.push({ label: "Phiên bản mô hình", value: forecast.modelVersion });
  if (forecast.datasetKind) facts.push({ label: "Dữ liệu huấn luyện", value: forecast.datasetKind });
  if (forecast.details) facts.push({ label: "Lý do chọn cách dự báo", value: forecast.details.selectionReason });
  for (const code of forecast.details?.warnings ?? []) facts.push({ label: "Lưu ý của dịch vụ", value: WARNING_LABELS[code] ?? code });
  return facts;
}
