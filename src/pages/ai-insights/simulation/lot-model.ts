import type { LotScenario, LotSimulation } from "@/api/profit-simulation";
import { addDays } from "../charts/chart-utils";
import { capLine, RETURN_STATUS, returnTermsLine, supplierLine, supplierPolicyLink } from "@/lib/lot-handling-text";

type Ready = Extract<LotSimulation, { status: "READY" }>;
type AnySim = LotSimulation;

/** Units sold of one case of a scenario. */
export const soldOf = (outcome: { fullPriceUnits: number; discountedUnits: number }) => outcome.fullPriceUnits + outcome.discountedUnits;

/** What happens to what is left at the mark, in a few words: "trả nhà cung cấp, hoàn 50% giá vốn" or "cách ly, hủy khi hết hạn". */
export function handlingText(sim: Pick<AnySim, "handling" | "returnTerms">): string {
  if (sim.handling === "RETURN") return `trả nhà cung cấp, hoàn ${(sim.returnTerms.refundPct ?? 0).toLocaleString("vi-VN")}% giá vốn`;
  return "cách ly, hủy khi hết hạn";
}

/** Why the lot is handled that way: the terms it was bought on, or that none were stated. */
export function termsText(sim: Pick<AnySim, "returnTerms"> & { returnInfo?: AnySim["returnInfo"] }): string {
  const { returnTerms: terms } = sim;
  const info = sim.returnInfo;
  if (info && info.status !== "NOT_STATED") {
    const supplier = `${supplierLine(info)}. `;
    const cap = capLine(info);
    const status = RETURN_STATUS[info.status].label;
    return `${status}. ${supplier}${returnTermsLine(info)}${cap ? ` ${cap}.` : ""}${info.status === "ELIGIBLE" || info.status === "NOT_YET" ? "" : " Phần còn lại ở mốc phải cách ly và hủy khi hết hạn."}`;
  }
  const supplier = terms.supplierName ? `Nhà cung cấp ${terms.supplierName}` : "Nhà cung cấp";
  const where = terms.source === "RECEIPT" ? `theo phiếu nhập ${terms.receiptCode ?? ""}`.trim() : "theo chính sách đổi trả của nhà cung cấp";
  if (terms.returnable === true) return `${supplier} nhận trả hàng cận date, hoàn ${(terms.refundPct ?? 0).toLocaleString("vi-VN")}% giá vốn (${where}).`;
  if (terms.returnable === false) return `${supplier} không nhận trả hàng cận date (${where}), nên phần còn lại ở mốc phải cách ly và hủy khi hết hạn.`;
  const who = info ? `${supplierLine(info)}. ` : "";
  return `${who}Lô này chưa khai điều kiện đổi trả cận date, nên đang tính như không trả được: phần còn lại ở mốc phải cách ly và mất toàn bộ vốn.`;
}

/** Where the owner can state the lot's return terms: its receipt line, else the supplier's catalog. */
export const termsLinkFor = (sim: Pick<AnySim, "returnTerms"> & { returnInfo?: AnySim["returnInfo"] }) =>
  sim.returnInfo ? supplierPolicyLink(sim.returnInfo.supplier?.id) : sim.returnTerms.receiptId ? `/purchases/receipts/${sim.returnTerms.receiptId}` : "/purchases/suppliers";

/** The discounts that start on `startDay`, smallest first. */
export const discountsAt = (sim: Ready, startDay: number) =>
  sim.scenarios.filter((scenario) => scenario.startDay === startDay).sort((a, b) => a.discountPercent - b.discountPercent);

/** The start day to show first: the advised discount's, else tomorrow (or the first on offer). */
export function defaultStart(sim: Ready): number {
  const advised = sim.scenarios.find((scenario) => scenario.id === sim.recommendedId);
  return advised?.startDay ?? sim.startDays[0]?.startDay ?? 1;
}

/** The promotions form opened on this lot for a discount of the promotion phase: from its start day to the handling mark. */
export function promotionLinkFor(sim: Pick<AnySim, "today" | "lot" | "markDate">, scenario: LotScenario): string {
  const { lot } = sim;
  const name = `Giảm ${scenario.discountPercent}% lô ${lot.lotNumber} ${lot.productName}`;
  const params = new URLSearchParams({
    new: "1", scope: "LOT", lot: lot.id, value: String(scenario.discountPercent), from: addDays(sim.today, scenario.startDay), to: sim.markDate, name: name.slice(0, 150),
  });
  return `/promotions?${params}`;
}

/** The vendor return slip of this lot; it fills in the stock on hand and the refund of the terms the lot was bought on. */
export const returnLinkFor = (lotItemId: string) => `/purchases/returns?${new URLSearchParams({ lotItemId })}`;

/** The lot on the lots page, where it can be quarantined. */
export const lotLinkFor = (lotItemId: string) => `/inventory/lots?focus=${encodeURIComponent(lotItemId)}`;
