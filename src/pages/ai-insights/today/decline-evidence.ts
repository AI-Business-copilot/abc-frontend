import type { Insight, PromotionNote, SalesHistory } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import type { DeclineChartModel } from "../charts/decline-chart-data";
import { shortDay } from "../charts/stock-chart-data";
import type { EvidenceCard } from "./stock-evidence";

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const num = (record: Record<string, unknown>, key: string) => {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};
const range = (from: string, to: string) => `${shortDay(from)}–${shortDay(to)}`;

const discountLabel = (note: PromotionNote) =>
  note.discountType === "PERCENTAGE" ? `giảm ${fmt(note.discountValue)}%` : `giảm ${fmt(note.discountValue)} ₫`;
const scopeLabel = (note: PromotionNote) =>
  note.scope === "STORE" ? "toàn cửa hàng"
    : note.scope === "LOT" ? "riêng một lô của sản phẩm này"
      : note.scope === "CATEGORY" ? `nhóm hàng ${note.categoryNames.join(", ") || "đã chọn"}`
      : note.productCount > 1 ? `sản phẩm này và ${fmt(note.productCount - 1)} sản phẩm khác` : "riêng sản phẩm này";
const promotionLine = (note: PromotionNote) =>
  `“${note.name}”: ${discountLabel(note)}, ${scopeLabel(note)}, từ ${shortDay(note.startsOn)} đến ${shortDay(note.endsOn)}${note.usageLimitReached ? " (đã hết lượt dùng)" : ""}.`;

export interface DeclineEvidence {
  cards: EvidenceCard[];
  /** What to look at next, depending on what the numbers show; never a claim about the cause. */
  guidance: string[];
  limits: string[];
  /** Stock may explain the drop, so ordering is worth a look. */
  stockMayExplain: boolean;
  /** What the promotions say right now, and the suggestion to consider one; null when they could not be read. */
  promotionHint: string | null;
  /** A promotion could help: none is running or coming, and the product is in stock and did not just run out. */
  canSuggestPromotion: boolean;
}

/** The promotions that ended during the two periods compared (or used up their limit), which can pull sales back to normal. */
function endedPromotions(promotions: PromotionNote[], model: DeclineChartModel | null, history: SalesHistory, periodDays: number | null): PromotionNote[] {
  const to = model?.recent.to ?? history.asOf;
  const from = model?.previous.from ?? addDays(history.asOf, -((periodDays ?? 14) * 2 - 1));
  return promotions.filter((note) => note.state === "ENDED" && note.startsOn <= to && note.endsOn >= from && (note.usageLimitReached || note.endsOn <= to));
}

/**
 * What an alert about falling sales rests on: the two periods, and whether the product ran out (which cuts the sales
 * without any fall in demand) or a promotion just ended (which pulls the sales back to normal). A promotion is not a
 * reason for sales to fall, so apart from one that ended it only shows as a thing the owner could consider.
 */
export function declineEvidence(finding: Insight, history: SalesHistory | null | undefined, model: DeclineChartModel | null): DeclineEvidence {
  const m = finding.metrics;
  const periodDays = model?.periodDays ?? num(m, "periodDays");
  const recentStored = num(m, "recentUnits");
  const previousStored = num(m, "previousUnits");
  const stockNow = history?.stockAvailable ?? num(m, "stockAvailable");

  const periods: EvidenceCard = model
    ? {
      key: "periods", title: "Hai kỳ so sánh",
      headline: `Kỳ này ${fmt(model.recent.units)} · Kỳ trước ${fmt(model.previous.units)}`,
      lines: [
        `Kỳ này (${range(model.recent.from, model.recent.to)}): ${fmt(model.recent.units)} sản phẩm, khoảng ${fmt(model.recent.perDay)}/ngày.`,
        `Kỳ trước (${range(model.previous.from, model.previous.to)}): ${fmt(model.previous.units)} sản phẩm, khoảng ${fmt(model.previous.perDay)}/ngày.`,
        "Số bán đã trừ hàng trả.",
        ...(model.differsFromAlert ? [`Số bán vừa đọc khác lần phân tích (kỳ này ${fmt(recentStored ?? 0)}, kỳ trước ${fmt(previousStored ?? 0)}); hãy phân tích lại.`] : []),
      ],
      badge: model.differsFromAlert ? { label: "Khác lần phân tích", tone: "limited" } : { label: "Khớp cảnh báo", tone: "good" },
    }
    : {
      key: "periods", title: "Hai kỳ so sánh",
      headline: recentStored !== null && previousStored !== null ? `Kỳ này ${fmt(recentStored)} · Kỳ trước ${fmt(previousStored)}` : "Chưa rõ số bán hai kỳ",
      lines: [periodDays ? `Mỗi kỳ ${fmt(periodDays)} ngày; số bán đã trừ hàng trả.` : "Số bán đã trừ hàng trả.", "Số liệu tại lần phân tích."],
      badge: { label: "Có thể đã cũ", tone: "limited" },
    };

  const recentOut = model?.recent.outOfStockDays ?? 0;
  const previousOut = model?.previous.outOfStockDays ?? 0;
  const outNow = (model ? false : stockNow !== null && stockNow <= 0) || m.possibleStockoutBias === true;
  const stockMayExplain = model ? recentOut > 0 || m.possibleStockoutBias === true : outNow;
  const stock: EvidenceCard = model
    ? {
      key: "stockout", title: "Có hết hàng không?",
      headline: recentOut > 0 ? `Hết hàng ${fmt(recentOut)}/${fmt(model.periodDays)} ngày kỳ này` : "Không hết hàng kỳ này",
      lines: [
        ...(previousOut > 0 ? [`Kỳ trước hết hàng ${fmt(previousOut)} ngày.`] : []),
        ...(m.possibleStockoutBias === true && recentOut === 0 ? ["Sản phẩm từng hết hàng gần đây nên số bán có thể thấp hơn nhu cầu thực."] : []),
        "Ngày hết hàng làm số bán thấp hơn nhu cầu thật.",
      ],
      badge: stockMayExplain ? { label: "Có thể ảnh hưởng", tone: "limited" } : { label: "Không thấy", tone: "good" },
    }
    : {
      key: "stockout", title: "Có hết hàng không?",
      headline: outNow ? "Có thể đã hết hàng gần đây" : "Chưa rõ",
      lines: ["Chưa đọc được từng ngày bán và tồn kho lúc này."],
      badge: outNow ? { label: "Có thể ảnh hưởng", tone: "limited" } : { label: "Chưa rõ", tone: "missing" },
    };

  const promotions = history?.promotions ?? null;
  const ended = history && promotions ? endedPromotions(promotions, model, history, periodDays) : [];
  const running = promotions?.filter((note) => note.state === "ACTIVE") ?? [];
  const coming = promotions?.filter((note) => note.state === "UPCOMING") ?? [];
  const shown = ended.slice(0, 3);
  const promotion: EvidenceCard = promotions === null || !history
    ? { key: "promotion", title: "Đợt khuyến mãi vừa kết thúc?", headline: "Chưa đọc được", lines: ["Chưa đọc được các đợt khuyến mãi lúc này."], badge: { label: "Chưa rõ", tone: "missing" } }
    : ended.length > 0
      ? {
        key: "promotion", title: "Đợt khuyến mãi vừa kết thúc?",
        headline: `${fmt(ended.length)} đợt khuyến mãi vừa kết thúc`,
        lines: [...shown.map(promotionLine), ...(ended.length > shown.length ? [`Và ${fmt(ended.length - shown.length)} đợt khác.`] : []), "Số bán kỳ trước có thể cao hơn bình thường nhờ khuyến mãi, nên số bán đang trở về mức thường."],
        badge: { label: "Có thể là lý do", tone: "limited" },
      }
      : { key: "promotion", title: "Đợt khuyến mãi vừa kết thúc?", headline: "Không thấy đợt khuyến mãi nào vừa kết thúc", lines: ["Chỉ tính các khuyến mãi giảm giá trực tiếp cho sản phẩm này."], badge: { label: "Không thấy", tone: "good" } };

  const guidance: string[] = [];
  if (stockMayExplain) guidance.push("Nếu số bán giảm vì hết hàng: kiểm tra tồn kho và đơn nhập, nhập hàng sớm hơn để không bỏ lỡ doanh thu.");
  if (ended.length > 0) guidance.push("Khuyến mãi vừa kết thúc: số bán có thể đang trở về mức bình thường, hãy so với mức bán trước khi có khuyến mãi trước khi kết luận nhu cầu yếu đi.");
  if (model && promotions !== null && !stockMayExplain && ended.length === 0) guidance.push("Không thấy hết hàng hay khuyến mãi vừa kết thúc làm lệch số bán: nên xem lại giá, đối thủ, mùa vụ và vị trí trưng bày.");
  if (!model) guidance.push("Hãy xem phân tích bán hàng của sản phẩm để biết số bán thay đổi ra sao.");

  const canSuggestPromotion = promotions !== null && running.length === 0 && coming.length === 0 && stockNow !== null && stockNow > 0 && !stockMayExplain;
  const promotionHint = promotions === null ? null
    : running.length > 0 ? `Đang có khuyến mãi ${running.map((note) => `“${note.name}”`).join(", ")} đến ${shortDay(running[0].endsOn)}.`
      : coming.length > 0 ? `Sắp có khuyến mãi “${coming[0].name}” từ ${shortDay(coming[0].startsOn)}.`
        : canSuggestPromotion ? "Hiện chưa có khuyến mãi cho sản phẩm này. Có thể cân nhắc tạo khuyến mãi để bán nhiều hơn."
          : null;

  return {
    cards: [periods, stock, promotion],
    guidance,
    limits: [
      "Chỉ so hai kỳ liền nhau; hệ thống không biết các thay đổi bên ngoài cửa hàng.",
      "Hết hàng và khuyến mãi vừa kết thúc chỉ là lý do có thể, hệ thống chưa chứng minh được nguyên nhân.",
    ],
    stockMayExplain,
    promotionHint,
    canSuggestPromotion,
  };
}
