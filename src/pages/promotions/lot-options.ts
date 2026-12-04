import type { Promotion, PromotionLotOption } from "@/api/promotions";

/** 2026-12-27 → 27/12/2026 */
export const dayText = (day: string) => day.split("-").reverse().join("/");

export const lotLabel = (lot: PromotionLotOption) =>
  `${lot.productName} · Lô ${lot.lotNumber} · hạn ${dayText(lot.expirationDate)} · còn ${lot.quantity.toLocaleString("vi-VN")}`;

/** The latest moment a promotion on this lot may run, as the form's date-time text: the end of its expiry day. */
export const lotLastMoment = (lot: Pick<PromotionLotOption, "expirationDate">) => `${lot.expirationDate}T23:59`;

/** Lots expiring sooner are sold first, so this lot only starts to sell once they are gone. */
export function earlierLotsNote(lot: Pick<PromotionLotOption, "earlierLotCount">): string | null {
  return lot.earlierLotCount > 0
    ? `Sản phẩm này còn ${lot.earlierLotCount} lô khác hết hạn sớm hơn. Hàng được bán lô hết hạn sớm trước, nên khuyến mãi này chỉ phát huy khi các lô đó đã bán hết. Hãy cân nhắc xử lý các lô sớm hơn trước.`
    : null;
}

/** The lot a promotion is set on, as the form's lot list shows it, even when the lot has since sold out or expired and left the options. */
export function lotOfPromotion(promotion: Promotion): PromotionLotOption | null {
  const target = promotion.targets.find(item => item.lotItem);
  if (!target?.lotItem) return null;
  return {
    id: target.lotItem.id, lotNumber: target.lotItem.lot.lotNumber, expirationDate: target.lotItem.expirationDate.slice(0, 10), quantity: 0,
    variantId: "", sku: target.lotItem.variant.sku, productTemplateId: "", productName: target.lotItem.variant.template.name, earlierLotCount: 0,
  };
}

/** What the list shows under a promotion's name: who it is for. */
export function targetText(promotion: Promotion): string {
  if (promotion.scope === "STORE") return "Toàn cửa hàng";
  if (promotion.scope === "LOT") {
    const lot = lotOfPromotion(promotion);
    return lot ? `Lô ${lot.lotNumber} · ${lot.productName} (hạn ${dayText(lot.expirationDate)})` : "Lô hàng";
  }
  return promotion.targets.map(target => target.category?.name ?? target.productTemplate?.name).filter(Boolean).join(", ");
}
