import type { BehaviourDimension, ForecastFactors, ProductSegment } from "@/api/ai-insights";

/**
 * Block D, "Đặc điểm bán hàng trong lịch sử": how this product (or the products like it) sold on promotions and occasions
 * against ordinary days, as backend `forecast-behaviour.ts` measured it in the shop's measurement. Business facts only: no
 * figure is worked out here, nothing is said of the forecast, and the adjustments of the same days are left to block C,
 * reached by link.
 *
 * A dimension is told as a conclusion only when the backend vouched for one (`reaction`, from the product's own history or
 * its category's). A dimension it looked at but could not conclude on (source NONE with occasions of its own) is listed apart,
 * by name and reason only: its unconfirmed `lift` is never shown. One with no occasion of its own and no category weighed
 * for it was not looked at, and is not listed at all.
 */

/** The order the dimensions have always been shown in. */
const ORDER: readonly BehaviourDimension[] = ["PROMOTION", "gift", "shopping_day", "tet", "school"];

export const TRAIT_NAMES: Record<BehaviourDimension, string> = {
  PROMOTION: "Khuyến mãi", tet: "Dịp Tết", gift: "Dịp tặng quà", shopping_day: "Ngày hội mua sắm", school: "Mùa tựu trường",
};

export const TRAITS_LEAD = "Mức bán so với ngày thường, ước tính từ lịch sử.";
export const OWN_SOURCE = "Dữ liệu của mặt hàng này";
export const CATEGORY_SOURCE = "Dữ liệu các mặt hàng cùng loại";
export const CATEGORY_SCOPE = "Ước tính từ các mặt hàng cùng loại, không phải mức bán đã xác định riêng cho mặt hàng này.";
export const TRAITS_NONE = "Chưa có kết quả xác định đặc điểm bán hàng trong lịch sử.";
export const TRAITS_EMPTY = "Chưa xác định được đặc điểm bán hàng đủ căn cứ.";
export const TRAITS_UNREADABLE = "Chưa đọc được kết quả đặc điểm bán hàng.";

/** The days the figure was read on, as `measureBehaviour` counts them. */
const COUNTED: Record<"PROMOTION" | "EVENT", string> = {
  PROMOTION: "Ngày khuyến mãi không trùng dịp lễ, còn hàng và mở cửa.",
  EVENT: "Ngày trước và trong dịp, không có khuyến mãi giảm giá từ 5% trở lên, còn hàng và mở cửa.",
};

/** "Xem cách xác định đặc điểm". */
export const METHOD_LINES = [
  "Hệ thống so sánh mức bán vào những ngày có yếu tố với mức bán ước tính theo ngày thường.",
  "Ngày thường dùng để so sánh là các ngày lân cận không có dịp lễ hoặc khuyến mãi giảm giá từ 5% trở lên, còn hàng và mở cửa. Hệ thống tính đến sự khác nhau về mức bán giữa các thứ trong tuần.",
  "Hệ thống chỉ hiển thị kết luận khi có đủ căn cứ từ dữ liệu bán hàng.",
];
export const CATEGORY_METHOD = "Dữ liệu đang xem chưa có số dịp quan sát của cả danh mục.";

/** "Xem điều chỉnh liên quan". */
export const GROUPING_LINE = "Hệ thống dùng đặc điểm bán hàng để xếp các mặt hàng có phản ứng tương đồng vào cùng nhóm khi học điều chỉnh.";
export const NOT_ADDED_LINE = "Mức thay đổi ở trên không phải mức tăng hoặc giảm được cộng vào dự báo.";
export const AFTER_LINE = "Đặc điểm ở trên phản ánh giai đoạn trước và trong dịp. Điều chỉnh sau dịp được đánh giá riêng.";
export const NO_RELATED = "Chưa có thông tin điều chỉnh tương ứng.";

/** Why a dimension looked at has no conclusion, as far as the backend says. */
export const PENDING_REASONS = {
  FEW: "Chưa có đủ dữ liệu để xác định đặc điểm bán hàng.",
  OWN_DIFFERS: "Kết quả của riêng mặt hàng chưa phù hợp với đặc điểm của danh mục.",
  CATEGORY_MIXED: "Các mặt hàng trong danh mục có phản ứng chưa đủ tương đồng.",
  UNKNOWN: "Chưa đủ căn cứ để kết luận mức bán so với ngày thường.",
} as const;
/** Occasions a dimension needs before its own history can speak (BEHAVIOUR_RULES.minOccasions). */
const MIN_OCCASIONS = 2;

export interface TraitLink { key: string; label: string }

export interface HistoryTrait {
  key: BehaviourDimension;
  name: string;
  own: boolean;
  source: string;
  /** "Cao hơn khoảng 52%", "Thấp hơn khoảng 30%", "Gần như không đổi". */
  conclusion: string;
  /** Layer 2: the product's own occasions ("3 đợt"), only for its own history; null otherwise. */
  observed: { label: string; value: string } | null;
  /** Layer 2: said for a category's figure instead of a count. */
  scope: string | null;
  counted: string;
  /** Layer 3, "Xem điều chỉnh liên quan": block C's rows of the same days that exist, by key. */
  links: TraitLink[];
  /** Under the grouping sentence: what the figure is not, or that the days after the occasion are apart. */
  relatedLine: string;
}

export interface PendingTrait { key: BehaviourDimension; name: string; reason: string }

export type HistoryTraitsView =
  | { kind: "none"; text: string }
  | { kind: "ready"; traits: HistoryTrait[]; pending: PendingTrait[]; empty: string | null };

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** "Cao hơn khoảng 52%": the lift as the backend gave it, a whole percent, never a sign or "0%" for a real change. */
export function traitConclusion(reaction: ProductSegment["reaction"], lift: number | null): string | null {
  if (reaction === "FLAT") return "Gần như không đổi";
  if (!reaction || !finite(lift) || lift <= 0) return null;
  const up = reaction !== "DOWN";
  // A lift on the other side of 1 than its reaction says is not read at all.
  if (up ? lift <= 1 : lift >= 1) return null;
  const share = Math.abs(lift - 1) * 100;
  const word = up ? "Cao hơn" : "Thấp hơn";
  return Math.round(share) < 1 ? `${word} dưới 1%` : `${word} khoảng ${Math.round(share).toLocaleString("vi-VN")}%`;
}

function linksOf(dimension: BehaviourDimension, known: ReadonlySet<string>): TraitLink[] {
  const wanted = dimension === "PROMOTION"
    ? [{ key: "PROMOTION", label: "Xem điều chỉnh khuyến mãi" }]
    : [{ key: `EVENT-${dimension}-BUILDUP`, label: "Xem điều chỉnh trước và trong dịp" }, { key: `EVENT-${dimension}-AFTER`, label: "Xem điều chỉnh sau dịp" }];
  return wanted.filter((link) => known.has(link.key));
}

function pendingReason(item: ProductSegment): string {
  if (item.declined === "OWN_DIFFERS") return PENDING_REASONS.OWN_DIFFERS;
  if (item.declined === "CATEGORY_MIXED") return PENDING_REASONS.CATEGORY_MIXED;
  if (item.occasions < MIN_OCCASIONS) return PENDING_REASONS.FEW;
  return PENDING_REASONS.UNKNOWN;
}

/**
 * The product's traits from the measurement: those concluded, in the usual order, and those looked at without a conclusion.
 * `known` is block C's row keys, for the links to the adjustments of the same days.
 */
export function historyTraits(factors: ForecastFactors | null | undefined, variantId: string, known: ReadonlySet<string>): HistoryTraitsView {
  const behaviour = factors?.behaviour?.[variantId] as Partial<Record<BehaviourDimension, ProductSegment>> | undefined;
  if (!factors || !behaviour) return { kind: "none", text: TRAITS_NONE };
  const traits: HistoryTrait[] = [];
  const pending: PendingTrait[] = [];
  if (typeof behaviour !== "object") return { kind: "none", text: TRAITS_UNREADABLE };
  const dimensions = [...ORDER, ...(Object.keys(behaviour) as BehaviourDimension[]).filter((key) => !ORDER.includes(key))];
  // Results read: concluded, looked at without a conclusion, or soundly not looked at; the rest could not be read.
  let given = 0, read = 0;
  for (const dimension of dimensions) {
    const item = behaviour[dimension];
    if (item === undefined) continue;
    given += 1;
    if (!item || typeof item !== "object" || !TRAIT_NAMES[dimension]) continue;
    if (item.source === "NONE" && !item.declined && item.occasions === 0) read += 1;
    const name = TRAIT_NAMES[dimension];
    if (item.source === "OWN_HISTORY" || item.source === "CATEGORY") {
      const conclusion = traitConclusion(item.reaction, item.lift);
      // A conclusion that cannot be read is neither told nor taken for a dimension without one.
      if (!conclusion) continue;
      read += 1;
      const own = item.source === "OWN_HISTORY";
      const promotion = dimension === "PROMOTION";
      traits.push({
        key: dimension, name, own, source: own ? OWN_SOURCE : CATEGORY_SOURCE, conclusion,
        observed: own && finite(item.occasions) && item.occasions > 0
          ? { label: promotion ? "Số đợt khuyến mãi được ghi nhận" : "Số dịp được ghi nhận", value: `${item.occasions.toLocaleString("vi-VN")} ${promotion ? "đợt" : "dịp"}` }
          : null,
        scope: own ? null : CATEGORY_SCOPE,
        counted: promotion ? COUNTED.PROMOTION : COUNTED.EVENT,
        links: linksOf(dimension, known),
        relatedLine: promotion ? NOT_ADDED_LINE : AFTER_LINE,
      });
    } else if (item.source === "NONE" && (item.declined || (finite(item.occasions) && item.occasions > 0))) {
      // Looked at (occasions of its own, or its category's reaction weighed) but not concluded; one with neither was not.
      read += 1;
      pending.push({ key: dimension, name, reason: pendingReason(item) });
    }
  }
  // Every result given unreadable (fields missing, a wrong shape, values not valid): never taken for history without a conclusion.
  if (given > 0 && read === 0) return { kind: "none", text: TRAITS_UNREADABLE };
  return { kind: "ready", traits, pending, empty: traits.length ? null : TRAITS_EMPTY };
}
