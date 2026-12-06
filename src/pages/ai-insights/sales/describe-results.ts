import type { PerformanceAmounts, PerformanceComparison, PerformanceProduct } from "@/api/product-performance";
import type { LotImpact } from "@/api/sales-results";
import { centsOf, changeOf, changePhrase, compactMoney, fromCents, unitsChange } from "./format";
import { hasLotNotes, productImpact, profitAfterLoss } from "./lot-impact-text";

/** Defaults for what counts as "worth noticing"; they are judgement calls, not facts about the store. */
export const THRESHOLDS = {
  marginShiftPoints: 2,
  returnRateHighlight: 0.1,
  returnRateTag: 0.15,
  returnTagMinUnits: 10,
  discountShare: 0.1,
  concentration: 0.4,
  concentrationMinProducts: 3,
  lowMarginGapPoints: 10,
  lowMarginMinRevenueShare: 0.05,
} as const;

export type Tone = "good" | "bad" | "info";
export interface Highlight { id: string; tone: Tone; text: string }
export interface ProductTag { id: string; label: string; tone: Tone; hint: string }

const pct = (ratio: number) => `${(ratio * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
const points = (value: number) => Math.abs(value).toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const margin = (amounts: PerformanceAmounts) => (amounts.marginPercent === null ? null : Number(amounts.marginPercent));

function profitText(value: string) {
  return centsOf(value) < 0n ? `Lỗ gộp ${compactMoney(value.slice(1))}` : `Lợi nhuận gộp ${compactMoney(value)}`;
}

export function describeResults(data: { totals: PerformanceComparison; items: PerformanceProduct[]; lotImpact?: LotImpact }, days: number) {
  const { current, previous, changes } = data.totals;
  if (data.items.length === 0) return { empty: true as const, headline: null, highlights: [] as Highlight[] };

  const profitChange = centsOf(current.grossProfit) < 0n ? "" : `, ${changePhrase(changes.grossProfit)}`;
  const headline = `Doanh thu thuần ${compactMoney(current.netRevenue)}, ${changePhrase(changes.netRevenue)} so với ${days} ngày liền trước. ${profitText(current.grossProfit)}${profitChange}.`;

  const highlights: Highlight[] = [];
  const diff = (item: PerformanceProduct) => centsOf(item.changes.netRevenue.difference);
  const riser = [...data.items].sort((a, b) => (diff(b) > diff(a) ? 1 : diff(b) < diff(a) ? -1 : 0))[0];
  const faller = [...data.items].sort((a, b) => (diff(a) > diff(b) ? 1 : diff(a) < diff(b) ? -1 : 0))[0];
  if (riser && diff(riser) > 0n) highlights.push({ id: "riser", tone: "good", text: `${riser.name} góp nhiều nhất vào mức tăng doanh thu (+${compactMoney(riser.changes.netRevenue.difference)}).` });
  const impact = data.lotImpact;
  if (faller && diff(faller) < 0n) {
    const lots = impact && hasLotNotes(productImpact(impact, faller.id)) ? "; sản phẩm này có lô ngừng bán hoặc đã trả NCC vì cận date" : "";
    highlights.push({ id: "faller", tone: "bad", text: `${faller.name} làm giảm doanh thu nhiều nhất (-${compactMoney(faller.changes.netRevenue.difference.slice(1))})${lots}.` });
  }
  // Products whose sales fell while some of their lots stopped selling (near-expiry mark) or were returned: the drop
  // may come from that, not from demand.
  const lotFallers = impact ? data.items.filter((item) => diff(item) < 0n && hasLotNotes(productImpact(impact, item.id))) : [];
  if (lotFallers.length > 0) {
    highlights.push({ id: "lots", tone: "info", text: `${lotFallers.length} sản phẩm giảm doanh thu có lô ngừng bán vì đến mốc cận date hoặc đã trả NCC (${lotFallers.slice(0, 2).map((item) => item.name).join(", ")}${lotFallers.length > 2 ? "…" : ""}); xem tab "Vì sao".` });
  }
  const scrapLoss = impact ? centsOf(impact.loss.current.value) : 0n;
  const vendorLoss = impact?.vendorReturn ? centsOf(impact.vendorReturn.current.loss) : 0n;
  if (impact && scrapLoss + vendorLoss > 0n) {
    const parts = [
      scrapLoss > 0n ? `hủy ${impact.loss.current.units.toLocaleString("vi-VN")} sản phẩm mất ${compactMoney(impact.loss.current.value)}` : null,
      vendorLoss > 0n ? `trả NCC được hoàn ${compactMoney(impact.vendorReturn!.current.refund)} trên giá vốn ${compactMoney(impact.vendorReturn!.current.cost)}` : null,
    ].filter(Boolean).join(", ");
    highlights.push({ id: "scrap-loss", tone: "bad", text: `Hàng tồn bị mất ${compactMoney(fromCents(scrapLoss + vendorLoss))} trong kỳ (${parts}); lãi còn lại ${compactMoney(profitAfterLoss(current.grossProfit, fromCents(scrapLoss + vendorLoss)))}.` });
  }

  const now = margin(current);
  const before = margin(previous);
  if (now !== null && before !== null && Math.abs(now - before) >= THRESHOLDS.marginShiftPoints) {
    const up = now > before;
    highlights.push({ id: "margin", tone: up ? "good" : "bad", text: `Biên lợi nhuận gộp ${up ? "tăng" : "giảm"} từ ${before.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}% ${up ? "lên" : "xuống"} ${now.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}% (${up ? "+" : "-"}${points(now - before)} điểm %).` });
  }
  if (current.unitsSold > 0 && current.unitsReturned / current.unitsSold >= THRESHOLDS.returnRateHighlight) {
    highlights.push({ id: "returns", tone: "bad", text: `Hàng trả chiếm ${pct(current.unitsReturned / current.unitsSold)} số lượng bán (${current.unitsReturned.toLocaleString("vi-VN")}/${current.unitsSold.toLocaleString("vi-VN")}).` });
  }
  const gross = centsOf(current.grossSales);
  const discount = centsOf(current.discountAmount);
  if (gross > 0n && Number(discount) / Number(gross) >= THRESHOLDS.discountShare) {
    highlights.push({ id: "discount", tone: "info", text: `Giảm giá chiếm ${pct(Number(discount) / Number(gross))} tiền hàng (${compactMoney(current.discountAmount)}).` });
  }
  const revenue = centsOf(current.netRevenue);
  const top = [...data.items].sort((a, b) => (centsOf(b.current.netRevenue) > centsOf(a.current.netRevenue) ? 1 : -1))[0];
  if (revenue > 0n && data.items.length >= THRESHOLDS.concentrationMinProducts && top && Number(centsOf(top.current.netRevenue)) / Number(revenue) >= THRESHOLDS.concentration) {
    highlights.push({ id: "concentration", tone: "info", text: `${top.name} chiếm ${pct(Number(centsOf(top.current.netRevenue)) / Number(revenue))} doanh thu thuần của kỳ; kết quả phụ thuộc nhiều vào sản phẩm này.` });
  }
  return { empty: false as const, headline, highlights: highlights.slice(0, 4) };
}

export function productTags(item: PerformanceProduct, totals: PerformanceComparison, impact?: LotImpact): ProductTag[] {
  const tags: ProductTag[] = [];
  const lots = impact ? productImpact(impact, item.id) : null;
  if (lots && hasLotNotes(lots)) tags.push({ id: "lots", label: "Lô cận date", tone: "info", hint: "Có lô ngừng bán vì đến mốc cận date, hoặc đã trả NCC, cách ly hay hủy trong kỳ." });
  if (lots && centsOf(lots.loss.current.value) > 0n) tags.push({ id: "scrap-loss", label: "Có hủy hàng", tone: "bad", hint: `Thiệt hại hủy hàng ${compactMoney(lots.loss.current.value)} trong kỳ.` });
  const { current, previous } = item;
  if (centsOf(current.grossProfit) < 0n) tags.push({ id: "loss", label: "Lỗ gộp", tone: "bad", hint: "Giá vốn cao hơn doanh thu thuần trong kỳ." });
  if (previous.unitsSold === 0 && current.unitsSold > 0) tags.push({ id: "new", label: "Mới có doanh thu", tone: "good", hint: "Kỳ trước chưa bán được sản phẩm này." });
  if (previous.unitsSold > 0 && current.unitsSold === 0) tags.push({ id: "stopped", label: "Không còn bán", tone: "bad", hint: "Kỳ trước có bán nhưng kỳ này chưa bán được." });
  if (current.unitsSold >= THRESHOLDS.returnTagMinUnits && current.unitsReturned / current.unitsSold >= THRESHOLDS.returnRateTag) {
    tags.push({ id: "returns", label: "Trả hàng cao", tone: "bad", hint: `Hàng trả từ ${pct(THRESHOLDS.returnRateTag)} số lượng bán.` });
  }
  const own = margin(current);
  const overall = margin(totals.current);
  const totalRevenue = centsOf(totals.current.netRevenue);
  if (own !== null && overall !== null && own <= overall - THRESHOLDS.lowMarginGapPoints && totalRevenue > 0n &&
    Number(centsOf(current.netRevenue)) / Number(totalRevenue) >= THRESHOLDS.lowMarginMinRevenueShare && centsOf(current.grossProfit) >= 0n) {
    tags.push({ id: "low-margin", label: "Biên thấp", tone: "info", hint: `Biên lợi nhuận thấp hơn mức chung ít nhất ${THRESHOLDS.lowMarginGapPoints} điểm %, trong khi chiếm phần đáng kể doanh thu.` });
  }
  return tags;
}

const sumCents = (items: PerformanceAmounts[], key: "grossSales" | "discountAmount" | "refundAmount" | "netRevenue" | "netCogs") =>
  items.reduce((sum, item) => sum + centsOf(item[key]), 0n);

function sumAmounts(items: PerformanceAmounts[]): PerformanceAmounts {
  const netRevenue = sumCents(items, "netRevenue");
  const netCogs = sumCents(items, "netCogs");
  const profit = netRevenue - netCogs;
  return {
    unitsSold: items.reduce((sum, item) => sum + item.unitsSold, 0),
    unitsReturned: items.reduce((sum, item) => sum + item.unitsReturned, 0),
    grossSales: fromCents(sumCents(items, "grossSales")),
    discountAmount: fromCents(sumCents(items, "discountAmount")),
    refundAmount: fromCents(sumCents(items, "refundAmount")),
    netRevenue: fromCents(netRevenue),
    netCogs: fromCents(netCogs),
    grossProfit: fromCents(profit),
    marginPercent: netRevenue > 0n ? fromCents((profit * 10000n) / netRevenue) : null,
  };
}

export const NO_CATEGORY = "Chưa phân nhóm";

/** Rolls products up to their categories, with the same exact arithmetic and ratio rules as the server. */
export function groupByCategory(items: PerformanceProduct[]): PerformanceProduct[] {
  const groups = new Map<string, PerformanceProduct[]>();
  for (const item of items) groups.set(item.category ?? NO_CATEGORY, [...(groups.get(item.category ?? NO_CATEGORY) ?? []), item]);
  return [...groups.entries()].map(([name, members]) => {
    const current = sumAmounts(members.map((item) => item.current));
    const previous = sumAmounts(members.map((item) => item.previous));
    return {
      id: `category:${name}`, name, category: name, current, previous,
      changes: {
        unitsSold: unitsChange(current.unitsSold, previous.unitsSold),
        unitsReturned: unitsChange(current.unitsReturned, previous.unitsReturned),
        netRevenue: changeOf(current.netRevenue, previous.netRevenue),
        grossProfit: changeOf(current.grossProfit, previous.grossProfit),
      },
      variants: [],
    };
  });
}
