import type { PromotionDiscountType, PromotionScope } from "@/api/promotions";

export type PromotionPrefill = {
  name: string;
  discountType: PromotionDiscountType;
  discountValue: string;
  scope: PromotionScope;
  targetIds: string[];
  startsAt?: string;
  endsAt?: string;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;

/**
 * Reads the "create a promotion" link other pages build; anything unexpected is ignored so a hand-edited URL cannot
 * prefill rubbish. A link for a lot (`scope=LOT&lot=…`) may leave out the discount and the dates: the owner chooses the
 * discount, and the form ends the promotion on the lot's expiry day.
 */
export function promotionPrefill(params: URLSearchParams): PromotionPrefill | null {
  if (params.get("new") !== "1") return null;
  const name = (params.get("name") ?? "").slice(0, 150);
  const value = params.get("value") ?? "";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";

  if (params.get("scope") === "LOT") {
    const lot = params.get("lot") ?? "";
    if (!UUID.test(lot)) return null;
    if (value !== "" && (!PERCENT.test(value) || Number(value) <= 0 || Number(value) > 100)) return null;
    if ((from !== "" && !DAY.test(from)) || (to !== "" && !DAY.test(to)) || (from && to && to < from)) return null;
    return {
      name, discountType: "PERCENTAGE", discountValue: value, scope: "LOT", targetIds: [lot],
      ...(from ? { startsAt: `${from}T00:00` } : {}), ...(to ? { endsAt: `${to}T23:59` } : {}),
    };
  }

  const product = params.get("product");
  if (params.get("type") !== "PERCENTAGE" || !PERCENT.test(value) || Number(value) <= 0 || Number(value) > 100) return null;
  if (params.get("scope") !== "PRODUCT" || !product) return null;
  if (!DAY.test(from) || !DAY.test(to) || to < from) return null;
  return {
    name,
    discountType: "PERCENTAGE", discountValue: value, scope: "PRODUCT", targetIds: [product],
    startsAt: `${from}T00:00`, endsAt: `${to}T23:59`,
  };
}
