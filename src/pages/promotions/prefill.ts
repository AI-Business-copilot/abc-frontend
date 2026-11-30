import type { PromotionDiscountType, PromotionScope } from "@/api/promotions";

export type PromotionPrefill = {
  name: string;
  discountType: PromotionDiscountType;
  discountValue: string;
  scope: PromotionScope;
  targetIds: string[];
  startsAt: string;
  endsAt: string;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Reads the "create a promotion" link other pages build; anything unexpected is ignored so a hand-edited URL cannot prefill rubbish. */
export function promotionPrefill(params: URLSearchParams): PromotionPrefill | null {
  if (params.get("new") !== "1") return null;
  const type = params.get("type");
  const value = params.get("value") ?? "";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const product = params.get("product");
  if (type !== "PERCENTAGE" || !/^\d{1,3}(\.\d{1,2})?$/.test(value) || Number(value) <= 0 || Number(value) > 100) return null;
  if (params.get("scope") !== "PRODUCT" || !product) return null;
  if (!DAY.test(from) || !DAY.test(to) || to < from) return null;
  return {
    name: (params.get("name") ?? "").slice(0, 150),
    discountType: "PERCENTAGE", discountValue: value, scope: "PRODUCT", targetIds: [product],
    startsAt: `${from}T00:00`, endsAt: `${to}T23:59`,
  };
}
