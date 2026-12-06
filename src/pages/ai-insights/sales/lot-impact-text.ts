import type { LotImpact, LotImpactNote, ProductLotImpact, SalesResults } from "@/api/sales-results";
import { centsOf, fromCents } from "./format";

/**
 * Words for how near-expiry lots touched the sales of a period: which lots stopped selling, and what was returned to the
 * supplier, quarantined and destroyed. Only destroyed goods are a loss; it is kept apart from the sales figures.
 */

const n = (value: number) => value.toLocaleString("vi-VN");
const day = (value: string) => `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`;
const money = (value: string) => `${Number(value).toLocaleString("vi-VN", { maximumFractionDigits: 0 })} ₫`;

const NO_RETURN = { units: 0, cost: "0.00", refund: "0.00", loss: "0.00", slips: 0, estimatedLines: 0 };
export const EMPTY_IMPACT: LotImpact = {
  loss: { current: { units: 0, value: "0.00", orders: 0 }, previous: { units: 0, value: "0.00", orders: 0 } },
  vendorReturn: { current: NO_RETURN, previous: NO_RETURN },
  products: [],
};

export const impactOf = (data: Pick<SalesResults, "lotImpact">): LotImpact => data.lotImpact ?? EMPTY_IMPACT;

/** The lot impact of one product, when it has any. */
export const productImpact = (impact: LotImpact, productId: string): ProductLotImpact | null =>
  impact.products.find((product) => product.productId === productId) ?? null;

/** Whether the product has lots that stopped selling or were handled: those explain a drop in its sales. */
export const hasLotNotes = (product: ProductLotImpact | null) => Boolean(product && product.lots.length > 0);

/**
 * "Lô L2 (SRM-1): đến mốc xử lý cận date từ 11/11/2026 nên ngừng bán · trả NCC 50 (1 phiếu) · cách ly 5 (5 hàng lỗi) ·
 * hủy 6 (thiệt hại 120.000 ₫)".
 */
export function lotNoteText(note: LotImpactNote): string {
  const parts = [
    note.stoppedOn
      ? note.stoppedOn >= note.expirationDate ? `hết hạn từ ${day(note.stoppedOn)} nên ngừng bán` : `đến mốc xử lý cận date từ ${day(note.stoppedOn)} nên ngừng bán`
      : null,
    note.returned.quantity > 0
      ? `trả NCC ${n(note.returned.quantity)} (${n(note.returned.slips)} phiếu${note.returned.refund !== undefined && note.returned.cost !== undefined ? `, hoàn ${money(note.returned.refund)} / giá vốn ${money(note.returned.cost)}` : ""})`
      : null,
    note.quarantined.quantity > 0
      ? `cách ly ${n(note.quarantined.quantity)}${note.quarantined.defective ? ` (${n(note.quarantined.defective)} hàng lỗi)` : ""}`
      : null,
    note.scrapped.quantity > 0 ? `hủy ${n(note.scrapped.quantity)} (thiệt hại ${money(note.scrapped.value)})` : null,
  ].filter(Boolean);
  return `Lô ${note.lotNumber} (${note.sku}): ${parts.join(" · ")}`;
}

/** One line for a product: how many of its lots stopped selling, and what was returned or destroyed. */
export function productImpactLine(product: ProductLotImpact): string {
  const stopped = product.lots.filter((lot) => lot.stoppedOn).length;
  const returned = product.lots.reduce((sum, lot) => sum + lot.returned.quantity, 0);
  const scrapped = product.lots.reduce((sum, lot) => sum + lot.scrapped.quantity, 0);
  const parts = [
    stopped ? `${n(stopped)} lô ngừng bán vì đến mốc cận date` : null,
    returned ? `đã trả NCC ${n(returned)}` : null,
    scrapped ? `đã hủy ${n(scrapped)}` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "Có lô cận date được xử lý trong kỳ";
}

/** Gross profit less the loss of destroyed goods. */
export const profitAfterLoss = (grossProfit: string, loss: string) => fromCents(centsOf(grossProfit) - centsOf(loss));
