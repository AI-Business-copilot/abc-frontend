import type { SalesResults } from "@/api/sales-results";
import { vendorReturnLink } from "@/lib/lot-handling-text";
import { centsOf, compactMoney, fromCents } from "./format";
import type { ProfitBridge } from "./profit-bridge";

/** One thing to do about what the period shows, with where to do it. */
export interface NextStep { id: string; text: string; link: { label: string; to: string } }

const n = (value: number) => value.toLocaleString("vi-VN");
const day = (value: string) => `${value.slice(8, 10)}/${value.slice(5, 7)}`;

/**
 * At most three things worth doing now, most urgent first: a lot that can still go back to its supplier (before the
 * deadline), the product whose purchase cost rose most, the product that sold much less for no lot reason, and the
 * destroyed goods of the period.
 */
export function nextSteps(data: Pick<SalesResults, "lotImpact">, bridge: ProfitBridge): NextStep[] {
  const steps: NextStep[] = [];
  const impact = data.lotImpact;

  // Lots that can still go back now, the nearest deadline first.
  const returnable = (impact?.products ?? []).flatMap((product) => product.lots
    .filter((lot) => (lot.now?.returnable ?? 0) > 0)
    .map((lot) => ({ product, lot })))
    .sort((a, b) => (a.lot.now?.deadline ?? "9999").localeCompare(b.lot.now?.deadline ?? "9999"));
  for (const { product, lot } of returnable.slice(0, 1)) {
    const until = lot.now?.deadline ? ` đến hết ${day(lot.now.deadline)}` : "";
    steps.push({
      id: `return-${lot.lotItemId}`,
      text: `${product.productName} (lô ${lot.lotNumber}) còn ${n(lot.now!.returnable)} sản phẩm trả NCC được${until}.`,
      link: { label: "Lập phiếu trả", to: vendorReturnLink(lot.lotItemId) },
    });
  }

  const factor = (key: string) => bridge.factors.find((entry) => entry.key === key);
  const cost = factor("cost");
  if (cost && cost.cents < 0n && cost.products[0]) {
    steps.push({
      id: "cost", text: `${cost.products[0].text}, làm lãi giảm ${compactMoney(fromCents(-cost.products[0].cents))}. Cân nhắc giá bán hoặc nhà cung cấp.`,
      link: { label: "Xem giá bán", to: `/app/scenarios?q=${encodeURIComponent(cost.products[0].name)}` },
    });
  }

  const volume = factor("volume");
  const lotNames = new Set((impact?.products ?? []).filter((product) => product.lots.some((lot) => lot.stoppedOn)).map((product) => product.productId));
  const slower = volume?.products.find((entry) => entry.cents < 0n && !lotNames.has(entry.id));
  if (slower) {
    steps.push({ id: "volume", text: `${slower.text}. Xem cảnh báo tồn kho và nhu cầu của sản phẩm này.`, link: { label: "Xem cảnh báo", to: `/app/today?q=${encodeURIComponent(slower.name)}` } });
  }

  const scrap = impact?.loss.current;
  if (scrap && centsOf(scrap.value) > 0n) {
    steps.push({ id: "scrap", text: `Kỳ này hủy ${n(scrap.units)} sản phẩm (${n(scrap.orders)} phiếu), mất ${compactMoney(scrap.value)}.`, link: { label: "Xem phiếu hủy", to: "/inventory/scrap" } });
  }
  return steps.slice(0, 3);
}
