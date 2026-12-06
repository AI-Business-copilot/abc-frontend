import type { Insight, PromotionNote } from "@/api/ai-insights";
import { money } from "@/pages/purchases/shared";
import { formatDate } from "./describe-finding";
import { promotionHint } from "./excess-evidence";
import type { EvidenceCard } from "./stock-evidence";

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const pace = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: value < 1 ? 2 : 1 });
const num = (record: Record<string, unknown>, key: string) => {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

export type ExpiryKind = "EXPIRED" | "UNSELLABLE" | "AT_RISK";

export interface ExpiryEvidence {
  kind: ExpiryKind;
  cards: EvidenceCard[];
  guidance: string[];
  limits: string[];
  /** What the promotions say right now; only for a lot that may not sell in time, and null when they could not be read. */
  promotionHint: string | null;
  /** A promotion already running or coming up on this very lot; then no other one needs to be suggested. */
  lotPromotion: PromotionNote | null;
}

const discountOf = (note: PromotionNote) => (note.discountType === "PERCENTAGE" ? `${fmt(note.discountValue)}%` : `${fmt(note.discountValue)} ₫`);
const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/**
 * What an alert about a lot rests on. A lot that has expired or cannot be sold needs handling, not a forecast, so its
 * grounds are the lot, its state and the money it holds. A lot that may not sell in time rests on how fast it sells
 * against the days it has left.
 */
export function expiryEvidence(finding: Insight, promotions: PromotionNote[] | null): ExpiryEvidence {
  const m = finding.metrics;
  const kind: ExpiryKind = finding.reasonCode === "EXPIRED_IN_STOCK" ? "EXPIRED" : finding.reasonCode === "UNSELLABLE_NEAR_EXPIRY" ? "UNSELLABLE" : "AT_RISK";
  const lotQty = num(m, "lotQuantity");
  const cost = num(m, "costPrice");
  const daysLeft = num(m, "daysToExpiry");
  const expiry = formatDate(finding.expirationDate ?? (typeof m.expirationDate === "string" ? m.expirationDate : null));
  const lotName = finding.lotNumber ? `Lô ${finding.lotNumber}` : "Lô hàng";
  const held = lotQty !== null && cost !== null ? lotQty * cost : null;
  const freshness: EvidenceCard["badge"] = finding.current ? { label: "Số liệu lần phân tích gần nhất", tone: "good" } : { label: "Có thể đã cũ", tone: "limited" };

  const lot: EvidenceCard = {
    key: "lot", title: "Lô hàng",
    headline: lotQty === null ? lotName : `${lotName}: ${fmt(lotQty)} sản phẩm`,
    lines: [`Hạn dùng ${expiry}.`, ...(cost !== null ? [`Giá vốn ${money(cost)}/sản phẩm.`] : [])],
    badge: freshness,
  };
  const value: EvidenceCard = {
    key: "value", title: "Vốn đang giữ",
    headline: held === null ? "Chưa rõ" : `Khoảng ${money(held)}`,
    lines: ["Tính theo giá vốn đang lưu, không phải khoản lỗ đã xảy ra."],
    badge: { label: "Theo giá vốn", tone: "good" },
  };

  if (kind === "EXPIRED") {
    return {
      kind,
      cards: [
        lot,
        { key: "state", title: "Tình trạng", headline: daysLeft !== null && daysLeft < 0 ? `Đã quá hạn ${fmt(Math.abs(daysLeft))} ngày` : "Đã hết hạn", lines: ["Lô đã hết hạn thì không được bán."], badge: { label: "Cần xử lý", tone: "limited" } },
        value,
      ],
      guidance: ["Ngừng bán lô này và kiểm tra hàng thực tế trên kệ và trong kho.", "Xử lý lô theo quy định của cửa hàng, ví dụ lập phiếu hủy hoặc trả nhà cung cấp."],
      limits: ["Cảnh báo dựa vào hạn dùng ghi trong hệ thống; hãy đối chiếu với hàng thật."],
      promotionHint: null,
      lotPromotion: null,
    };
  }
  if (kind === "UNSELLABLE") {
    return {
      kind,
      cards: [
        lot,
        { key: "state", title: "Tình trạng", headline: "Được ghi nhận không thể bán", lines: [daysLeft !== null && daysLeft > 0 ? `Hạn dùng còn ${fmt(daysLeft)} ngày nhưng lô không được bán.` : "Lô không được bán."], badge: { label: "Cần xử lý", tone: "limited" } },
        value,
      ],
      guidance: ["Kiểm tra vì sao lô được ghi là không thể bán (hư hỏng, thu hồi, chờ kiểm định…).", "Nếu không còn bán được, xử lý lô theo quy định của cửa hàng."],
      limits: ["Trạng thái do cửa hàng ghi nhận trong hệ thống; hệ thống không tự kiểm tra chất lượng hàng."],
      promotionHint: null,
      lotPromotion: null,
    };
  }

  const rate = num(m, "avgDaily30");
  const sellable = num(m, "projectedSellableQty");
  const risk = num(m, "atRiskQty");
  const clearanceDays = num(m, "clearanceDays");
  // The shop stops selling a lot at its handling mark, so selling time ends there, not at expiry.
  const sellDays = num(m, "sellDays") ?? (daysLeft !== null && clearanceDays !== null ? Math.max(0, daysLeft - clearanceDays) : null);
  const needed = lotQty !== null && sellDays !== null && sellDays > 0 ? lotQty / sellDays : null;
  const returns = m.returnable === true;
  const refundPct = num(m, "refundPct");
  const atMark = returns
    ? `trả nhà cung cấp${refundPct === null ? "" : `, hoàn ${fmt(refundPct)}% giá vốn`}`
    : m.returnable === false ? "cách ly và hủy khi hết hạn (nhà cung cấp không nhận trả)" : "cách ly và hủy khi hết hạn (chưa khai điều kiện đổi trả với nhà cung cấp)";
  const forecast = m.rateSource === "FORECAST";
  const atRiskValue = finding.valueAtRisk !== null && finding.valueAtRisk > 0 ? finding.valueAtRisk : null;
  const days: EvidenceCard = { ...lot, lines: [...(daysLeft !== null ? [`Còn ${fmt(daysLeft)} ngày đến hạn (tính đến lần phân tích).`] : []), ...lot.lines] };
  const pace1: EvidenceCard = rate !== null && rate > 0
    ? {
      key: "pace", title: "Tốc độ bán",
      headline: `Khoảng ${pace(rate)} sản phẩm/ngày`,
      lines: [forecast ? "Theo dự báo bán những ngày tới." : "Trung bình 30 ngày gần nhất, không tính ngày hết hàng.", ...(needed !== null ? [`Để bán hết lô trước mốc xử lý cần khoảng ${pace(needed)} sản phẩm/ngày.`] : [])],
      badge: forecast ? { label: "Từ dự báo", tone: "good" } : { label: "Từ số bán thực tế", tone: "good" },
    }
    : {
      key: "pace", title: "Tốc độ bán",
      headline: "Gần đây chưa có nhu cầu bán",
      lines: ["Không thấy số bán đáng kể trong 30 ngày gần nhất nên hệ thống không kỳ vọng bán được lô này."],
      badge: { label: "Chưa có nhu cầu", tone: "missing" },
    };
  const outcome: EvidenceCard = {
    key: "outcome", title: "Dự kiến tại mốc xử lý",
    headline: risk === null ? "Chưa rõ" : `Còn khoảng ${fmt(risk)} sản phẩm chưa bán`,
    lines: [
      ...(sellable !== null && lotQty !== null ? [`Dự kiến bán được khoảng ${fmt(sellable)}/${fmt(lotQty)} sản phẩm trước mốc xử lý.`] : []),
      `Tại mốc xử lý, phần còn lại sẽ ${atMark}.`,
      ...(atRiskValue !== null ? [`${returns ? "Vốn mất sau khi nhà cung cấp hoàn tiền" : "Giá vốn phần phải cách ly"}: ${money(atRiskValue)}.`] : []),
      "Hàng bán theo thứ tự lô hết hạn trước bán trước, nên lô này chỉ nhận phần nhu cầu còn lại sau các lô hết hạn sớm hơn.",
    ],
    badge: { label: "Ước tính", tone: "limited" },
  };

  const stage = m.stage === "PLAN" || m.stage === "CLEARANCE" ? m.stage : "DISCOUNT";
  const lotPromotion = promotions?.find((note) => note.scope === "LOT" && note.lotItemId === finding.lotItemId && note.state !== "ENDED") ?? null;
  const guidance: Record<typeof stage, string[]> = {
    PLAN: [
      "Còn nhiều thời gian: ngừng nhập thêm sản phẩm này cho đến khi lô bán bớt.",
      "Một khuyến mãi nhẹ hoặc trưng bày nổi bật bây giờ thường đỡ tốn hơn nhiều so với giảm sâu vào phút cuối.",
    ],
    DISCOUNT: [
      "Nên giảm giá ngay để bán bớt: từ mốc xử lý cửa hàng ngừng bán lô này.",
      returns
        ? "Phần chưa bán được tại mốc sẽ trả nhà cung cấp theo điều kiện lúc nhập hàng; dùng mô phỏng để xem giảm giá có lợi hơn trả hàng không."
        : "Lô này không trả được nhà cung cấp nên phần còn lại tại mốc sẽ mất toàn bộ vốn: ưu tiên bán sớm.",
    ],
    CLEARANCE: returns
      ? [
        "Ngừng bán lô này và lập phiếu trả nhà cung cấp cho số còn lại.",
        "Phiếu trả được điền sẵn tỷ lệ hoàn theo điều kiện lúc nhập hàng; hãy xác nhận số lượng với nhà cung cấp trước khi lưu.",
      ]
      : [
        "Ngừng bán và cách ly lô này; khi lô hết hạn, lập phiếu hủy ở trang quản lý lô.",
        "Nếu nhà cung cấp đồng ý nhận lại như một ngoại lệ, có thể lập phiếu trả thay cho cách ly.",
      ],
  };
  return {
    kind,
    cards: [days, pace1, outcome],
    guidance: guidance[stage],
    limits: ["Tính theo tốc độ bán hiện tại; khuyến mãi hoặc thay đổi nhu cầu có thể làm kết quả khác đi."],
    promotionHint: lotPromotion
      ? `${lotPromotion.state === "ACTIVE" ? `Lô này đang có khuyến mãi “${lotPromotion.name}” giảm ${discountOf(lotPromotion)} đến ${shortDay(lotPromotion.endsOn)}` : `Lô này sắp có khuyến mãi “${lotPromotion.name}” giảm ${discountOf(lotPromotion)} từ ${shortDay(lotPromotion.startsOn)}`}. Hãy theo dõi số bán trước khi giảm thêm.`
      : promotionHint(promotions === null ? null : promotions.filter((note) => note.scope !== "LOT")),
    lotPromotion,
  };
}
