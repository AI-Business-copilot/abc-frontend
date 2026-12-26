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

/**
 * Why the product's own level was or was not corrected, said of the level alone: it never reads as if the whole forecast
 * were left as it was. Lệch không cùng chiều gets its plain words when the newest weeks really went both ways.
 */
export function levelSentence(correction: ForecastCorrection | undefined): string | null {
  if (!correction) return null;
  switch (correction.reason) {
    case "APPLIED": {
      const up = correction.scale > 1;
      return `Các tuần gần đây liên tục bán ${up ? "nhiều" : "ít"} hơn dự báo và đã đạt đủ điều kiện điều chỉnh. Mức bán của mặt hàng được điều chỉnh ${up ? "tăng" : "giảm"} ${pct(Math.abs(correction.scale - 1))}.`;
    }
    case "INCONSISTENT": {
      const recent = (correction.weeks ?? []).slice(0, correction.recent ?? 0).filter((week) => week.predicted > 0).map((week) => week.actual / week.predicted);
      return recent.some((ratio) => ratio > 1) && recent.some((ratio) => ratio < 1)
        ? "Các tuần gần đây có lúc bán nhiều hơn, có lúc bán ít hơn dự báo. Hệ thống chưa nhận thấy sai lệch kéo dài về một phía nên chưa điều chỉnh mức bán của mặt hàng."
        : `Các tuần gần đây chưa có mức lệch trên ${pct(LEVEL_RULE.deviation)} kéo dài về cùng một phía, nên hệ thống chưa điều chỉnh mức bán của mặt hàng.`;
    }
    case "WITHIN_NOISE": return "Khi tính gộp các tuần, mức lệch vẫn nằm trong mức dao động thường gặp của số bán, nên hệ thống chưa điều chỉnh mức bán của mặt hàng.";
    case "SMALL_DEVIATION": return `Hệ thống nhận thấy mức bán có sai lệch kéo dài, nhưng mức cần điều chỉnh dưới ${pct(LEVEL_RULE.deadband)} nên chưa áp dụng điều chỉnh này.`;
    default: return correction.modelSince
      ? `Mô hình AI vừa được cập nhật. Hệ thống cần ít nhất ${LEVEL_RULE.minWeeks} tuần dự báo bằng mô hình mới để đánh giá lại mức bán của mặt hàng.`
      : "Chưa đủ tuần để đối chiếu số bán thực tế với dự báo, nên hệ thống chưa điều chỉnh mức bán của mặt hàng.";
  }
}

export type CheckState = "PASS" | "FAIL" | "SKIPPED";
export interface LevelCheck { key: string; title: string; state: CheckState;
  /** What the condition asks, said whatever its state. */
  need: string;
  /** What this product's weeks showed, for a condition looked at. */
  detail: string | null }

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
      key: "weeks", title: "Đủ dữ liệu để đối chiếu", state: state(0),
      need: `Cần ít nhất ${LEVEL_RULE.minWeeks} tuần hợp lệ.`,
      detail: `Hiện có ${all} tuần.`,
    },
    {
      key: "direction", title: "Sai lệch kéo dài về cùng một phía", state: state(1),
      need: `Các tuần gần nhất đều phải lệch hơn ${pct(LEVEL_RULE.deviation)} và cùng cao hơn hoặc cùng thấp hơn dự báo.`,
      detail: recent.length
        ? `${recent.length >= 3 ? "Xét 3 tuần gần nhất" : `Mới có ${recent.length} tuần nên xét cả ${recent.length}`}: số bán ${recent.map((week) => lean(week.ratio)).join("; ")}.`
        : null,
    },
    {
      key: "noise", title: "Mức lệch đủ lớn", state: state(2),
      need: "Mức lệch chung vượt mức biến động thường gặp của số bán.",
      detail: noise ? `Gộp ${all} tuần: số bán bằng ${pct(noise.ratio)} dự báo; cần dưới ${pct(noise.low)} hoặc trên ${pct(noise.high)}.` : null,
    },
    {
      key: "size", title: "Mức điều chỉnh đủ đáng kể", state: state(3),
      need: `Mức điều chỉnh tính được từ ${pct(LEVEL_RULE.deadband)} trở lên.`,
      detail: needed !== null && reached >= 3 ? `Tính từ ${all} tuần, cần điều chỉnh khoảng ${pct(Math.abs(needed - 1))}.` : null,
    },
  ];
  const lead = levelSentence(correction) ?? "";
  return { lead, checks, weeks };
}

export const LEVEL_EXPLANATION: Explanation = {
  what:
    "Hệ thống đối chiếu số bán thực tế với dự báo của chính mặt hàng này trong các tuần trước. Nếu dự báo liên tục thấp hơn " +
    "hoặc cao hơn thực tế, hệ thống sẽ điều chỉnh các dự báo tiếp theo theo hướng phù hợp.",
  use:
    "Giúp sửa những sai lệch kéo dài mà mô hình AI chưa xử lý tốt, thay vì thay đổi dự báo chỉ vì một tuần bán nhiều hoặc ít bất thường.",
  how:
    `Hệ thống đối chiếu tối đa ${LEVEL_RULE.maxWeeks} tuần gần nhất đủ điều kiện, so sánh số bán thực tế với dự báo gốc. Dự báo chỉ được ` +
    "điều chỉnh khi đạt cả 4 điều kiện và mức điều chỉnh được hạn chế để tránh thay đổi quá mạnh khi còn ít dữ liệu. Khi sai lệch " +
    "không còn, hệ thống sẽ dừng điều chỉnh.",
  guide: "muc-ban",
};
