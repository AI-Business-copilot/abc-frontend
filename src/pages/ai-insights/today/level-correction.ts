import type { ForecastCorrection } from "@/api/ai-insights";
import type { Explanation } from "./forecast-model";

/** The rule of the level correction, as the backend applies it (`CORRECTION` in forecast-accuracy). */
export const LEVEL_RULE = { minWeeks: 2, maxWeeks: 6, deviation: 0.1, deadband: 0.05, min: 0.7, max: 1.5 } as const;

type Reason = ForecastCorrection["reason"];
const ORDER: Reason[] = ["NOT_ENOUGH_WINDOWS", "INCONSISTENT", "WITHIN_NOISE", "SMALL_DEVIATION", "APPLIED"];

const pct = (value: number) => `${Math.round(value * 100)}%`;
const times = (value: number) => `×${value.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}`;

/** Short words for a week's decision, for a table cell. */
export function decisionLabel(scale: number, reason: Reason): string {
  switch (reason) {
    case "APPLIED": return `Có, ${times(scale)}`;
    case "NOT_ENOUGH_WINDOWS": return "Không: chưa đủ tuần";
    case "INCONSISTENT": return "Không: lệch không cùng chiều";
    case "WITHIN_NOISE": return "Không: lệch trong mức ngẫu nhiên";
    default: return "Không: lệch nhỏ";
  }
}

export type CheckState = "PASS" | "FAIL" | "SKIPPED";
export interface LevelCheck { key: string; title: string; state: CheckState; detail: string | null }

export interface LevelCorrectionView {
  lead: string;
  checks: LevelCheck[];
  /** The weeks read, newest first; `recent` marks the ones the direction is judged on. */
  weeks: Array<{ from: string; to: string; days: number; actual: number; predicted: number; ratio: number | null; recent: boolean }>;
}

/**
 * The level correction of today's forecast told as the four conditions it is decided on, in the order the rule checks them:
 * the first one not met is why nothing was corrected, and the ones after it were not looked at.
 */
export function levelCorrectionView(correction: ForecastCorrection | undefined): LevelCorrectionView | null {
  if (!correction) return null;
  const reached = ORDER.indexOf(correction.reason);
  const state = (step: number): CheckState => (reached > step ? "PASS" : reached === step ? "FAIL" : "SKIPPED");
  const weeks = (correction.weeks ?? []).map((week, index) => ({
    ...week, ratio: week.predicted > 0 ? week.actual / week.predicted : null, recent: index < (correction.recent ?? 0),
  }));
  const recent = weeks.filter((week) => week.recent);
  const noise = correction.noise;
  const all = correction.windows;
  const needed = correction.medianRatio === null || all < LEVEL_RULE.minWeeks
    ? null
    : 1 + (correction.medianRatio - 1) * (all / (all + 1));
  const lean = (ratio: number | null) => {
    if (ratio === null) return "—";
    const gap = Math.round(Math.abs(ratio - 1) * 100);
    return gap === 0 ? "bằng dự báo" : `${ratio > 1 ? "cao" : "thấp"} hơn ${gap}%`;
  };
  const checks: LevelCheck[] = [
    {
      key: "weeks", title: `Có ít nhất ${LEVEL_RULE.minWeeks} tuần đã kết thúc để đối chiếu`, state: state(0),
      detail: `Hiện có ${all} tuần.`,
    },
    {
      key: "direction",
      title: `Các tuần gần nhất đều bán lệch dự báo hơn ${pct(LEVEL_RULE.deviation)} và cùng một chiều (cùng cao hơn hoặc cùng thấp hơn)`,
      state: state(1),
      detail: recent.length
        ? `${recent.length >= 3 ? "Xét 3 tuần gần nhất" : `Mới có ${recent.length} tuần nên xét cả ${recent.length}`}: số bán ${recent.map((week) => lean(week.ratio)).join("; ")}.`
        : null,
    },
    {
      key: "noise", title: "Tính gộp các tuần, mức lệch lớn hơn mức dao động ngẫu nhiên", state: state(2),
      detail: noise ? `Gộp ${all} tuần: số bán bằng ${pct(noise.ratio)} dự báo; cần dưới ${pct(noise.low)} hoặc trên ${pct(noise.high)}.` : null,
    },
    {
      key: "size", title: `Mức cần điều chỉnh từ ${pct(LEVEL_RULE.deadband)} trở lên`, state: state(3),
      detail: needed !== null && reached >= 3 ? `Tính từ ${all} tuần, cần điều chỉnh khoảng ${pct(Math.abs(needed - 1))}.` : null,
    },
  ];
  const lead = correction.reason === "APPLIED"
    ? `Dự báo hiện tại đã được tự điều chỉnh ${times(correction.scale)} vì đạt đủ 4 điều kiện dưới đây.`
    : `Dự báo hiện tại chưa được tự điều chỉnh mức bán vì chưa đạt điều kiện ${reached + 1} dưới đây.`;
  return { lead, checks, weeks };
}

export const LEVEL_EXPLANATION: Explanation = {
  what:
    "Hệ thống so số bán thực tế với dự báo đã đưa ra cho chính mặt hàng này trong các tuần trước. Nếu dự báo liên tục thấp hơn " +
    "(hoặc cao hơn) số bán, các dự báo tiếp theo được nâng lên (hoặc hạ xuống) theo.",
  use:
    "Sửa những lệch kéo dài mà mô hình chưa kịp học, ví dụ mặt hàng bắt đầu bán chạy hơn hẳn trước đây, mà không chạy theo " +
    "một tuần bán bất thường.",
  how:
    `Lấy tối đa ${LEVEL_RULE.maxWeeks} tuần gần nhất đã kết thúc. Mỗi tuần chỉ tính những ngày không khuyến mãi, không dịp lễ và còn hàng ` +
    "(tuần có dưới 3 ngày như vậy bị bỏ qua), rồi chia số bán thực tế cho dự báo gốc, tức dự báo trước khi tự điều chỉnh. " +
    "Chỉ điều chỉnh khi đạt đủ 4 điều kiện, xét lần lượt: điều kiện 1 cần ít nhất 2 tuần; điều kiện 2 xét 3 tuần gần nhất " +
    "(mới có 2 tuần thì xét cả 2), để một tuần bất thường không làm thay đổi dự báo; điều kiện 3 và 4 tính gộp tất cả các tuần. " +
    "Mức điều chỉnh = 1 + (tỷ lệ ở giữa của các tuần − 1) × số tuần / (số tuần + 1): " +
    `2 tuần thì chỉnh 2/3 khoảng lệch, càng nhiều tuần cùng chiều càng chỉnh sát, và luôn trong khoảng ${times(LEVEL_RULE.min)} đến ${times(LEVEL_RULE.max)}. ` +
    "Vì luôn so với dự báo gốc, khi số bán trở lại như dự báo thì mức điều chỉnh tự mất. Quyết định được xét lại mỗi lần phân tích.",
  guide: "muc-ban",
};
