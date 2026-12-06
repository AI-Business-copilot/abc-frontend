import type { PerformanceAmounts, PerformanceProduct } from "@/api/product-performance";
import type { LotImpact, PeriodVendorReturn, ProductLotImpact, SalesResults } from "@/api/sales-results";
import { centsOf, compactMoney, fromCents } from "./format";

/**
 * Why the profit changed between two periods, split into a few factors an owner can act on, that add up exactly to the
 * change of the "profit left" (gross profit, less what destroyed goods and returns to suppliers lost).
 *
 * Per product, with u the units sold, S the sales after discounts and C the cost of the units sold:
 * - volume ("Bán nhiều/ít hơn"): (u₁ − u₀) × profit per unit of the previous period; a product sold in one period only
 *   puts all of its sales profit here;
 * - cost ("Giá nhập"): −(C₁ − u₁ × cost per unit of the previous period);
 * - price ("Giá bán / khuyến mãi"): what is left of the change of S − C, so the three add up exactly;
 * - customer returns: the change of (refund − cost of what came back to stock), with the sign that lowers the profit.
 * The shop-level factors are what returns to suppliers and destroyed goods lost, compared with the previous period.
 * These are a split by formula: they say where the profit moved, not why the business changed.
 */

export type FactorKey = "volume" | "price" | "cost" | "customerReturns" | "vendorReturns" | "scrap";

export interface FactorProduct { id: string; name: string; cents: bigint; text: string }
export interface Factor {
  key: FactorKey;
  /** "Bán ít hơn" · "Giá nhập tăng"… following the direction of the amount. */
  label: string;
  /** The amount in cents of the money strings: positive raises the profit. */
  cents: bigint;
  amount: string;
  /** The product that moved this factor most, in a few words. */
  text: string;
  products: FactorProduct[];
}

export interface ProfitBridge {
  /** Profit left of each period: gross profit less what destroyed goods and returns to suppliers lost. */
  before: string;
  after: string;
  change: string;
  /** Non-zero factors, the largest first. They add up to `change`. */
  factors: Factor[];
  stockLoss: { current: { scrap: string; vendor: string; total: string }; previous: { scrap: string; vendor: string; total: string } };
}

const ZERO_RETURN: PeriodVendorReturn = { units: 0, cost: "0.00", refund: "0.00", loss: "0.00", slips: 0, estimatedLines: 0 };
const vendorOf = (impact: LotImpact | ProductLotImpact | null | undefined) => impact?.vendorReturn ?? { current: ZERO_RETURN, previous: ZERO_RETURN };
const abs = (value: bigint) => (value < 0n ? -value : value);
/** a × b / c rounded half away from zero, in whole cents. */
const mulDiv = (a: bigint, b: bigint, c: bigint) => {
  const product = a * b;
  const sign = (product < 0n) !== (c < 0n) ? -1n : 1n;
  return sign * ((abs(product) * 2n + abs(c)) / (2n * abs(c)));
};
const n = (value: number) => value.toLocaleString("vi-VN");
const money = (cents: bigint) => compactMoney(fromCents(cents));
const perUnit = (total: bigint, units: number) => (units > 0 ? money(mulDiv(total, 1n, BigInt(units))) : "—");

function parts(amounts: PerformanceAmounts) {
  const salesCogs = centsOf(amounts.salesCogs ?? amounts.netCogs);
  return {
    units: amounts.unitsSold,
    returned: amounts.unitsReturned,
    sales: centsOf(amounts.grossSales) - centsOf(amounts.discountAmount),
    cost: salesCogs,
    refund: centsOf(amounts.refundAmount),
    returnedCogs: centsOf(amounts.returnedCogs ?? "0.00"),
  };
}

/** The sales factors of one product, in cents; they add up to the change of its gross profit. */
export function productFactors(item: Pick<PerformanceProduct, "current" | "previous">) {
  const now = parts(item.current);
  const before = parts(item.previous);
  const marginNow = now.sales - now.cost;
  const marginBefore = before.sales - before.cost;
  let volume: bigint;
  let cost = 0n;
  if (before.units > 0 && now.units > 0) {
    volume = mulDiv(BigInt(now.units - before.units), marginBefore, BigInt(before.units));
    cost = -(now.cost - mulDiv(BigInt(now.units), before.cost, BigInt(before.units)));
  } else {
    volume = marginNow - marginBefore;
  }
  const price = marginNow - marginBefore - volume - cost;
  const customerReturns = -(now.refund - now.returnedCogs) + (before.refund - before.returnedCogs);
  return { volume, price, cost, customerReturns, now, before };
}

const LABELS: Record<FactorKey, [up: string, down: string]> = {
  volume: ["Bán nhiều hơn", "Bán ít hơn"],
  price: ["Giá bán cao hơn / giảm giá ít hơn", "Giá bán thấp hơn / giảm giá nhiều hơn"],
  cost: ["Giá nhập giảm", "Giá nhập tăng"],
  customerReturns: ["Khách trả hàng ít hơn", "Khách trả hàng nhiều hơn"],
  vendorReturns: ["Mất ít hơn khi trả NCC", "Mất vốn khi trả NCC"],
  scrap: ["Hủy hàng ít hơn", "Hủy hàng nhiều hơn"],
};
export const factorLabel = (key: FactorKey, cents: bigint) => LABELS[key][cents >= 0n ? 0 : 1];

/** A few words about how one product moved one factor. */
function productText(key: FactorKey, item: PerformanceProduct, lots: ProductLotImpact | null): string {
  const f = productFactors(item);
  switch (key) {
    case "volume": {
      const stopped = lots?.lots.find((lot) => lot.stoppedOn);
      const why = f.now.units < f.before.units && stopped ? ` (lô ${stopped.lotNumber} ngừng bán từ ${stopped.stoppedOn!.slice(8, 10)}/${stopped.stoppedOn!.slice(5, 7)})` : "";
      return `${item.name} bán ${n(f.now.units)} thay vì ${n(f.before.units)}${why}`;
    }
    case "price": return `${item.name}: giá bán bình quân ${perUnit(f.before.sales, f.before.units)} → ${perUnit(f.now.sales, f.now.units)} mỗi sản phẩm`;
    case "cost": return `${item.name}: giá vốn ${perUnit(f.before.cost, f.before.units)} → ${perUnit(f.now.cost, f.now.units)} mỗi sản phẩm`;
    case "customerReturns": return `${item.name}: khách trả ${n(f.now.returned)} (kỳ trước ${n(f.before.returned)})`;
    default: return item.name;
  }
}

function impactText(key: "vendorReturns" | "scrap", product: ProductLotImpact): string {
  if (key === "scrap") return `${product.productName}: hủy ${n(product.loss.current.units)} sản phẩm (kỳ trước ${n(product.loss.previous.units)})`;
  const vendor = vendorOf(product).current;
  return `${product.productName}: trả NCC ${n(vendor.units)}, hoàn ${compactMoney(vendor.refund)} / giá vốn ${compactMoney(vendor.cost)}`;
}

/** What destroyed goods and returns to suppliers lost in a period, in cents. */
function stockLossOf(impact: LotImpact | null | undefined, period: "current" | "previous") {
  const scrap = centsOf(impact?.loss[period].value ?? "0.00");
  const vendor = centsOf(vendorOf(impact)[period].loss);
  return { scrap, vendor, total: scrap + vendor };
}

export function buildProfitBridge(data: Pick<SalesResults, "totals" | "items" | "lotImpact">): ProfitBridge {
  const impact = data.lotImpact;
  const lossNow = stockLossOf(impact, "current");
  const lossBefore = stockLossOf(impact, "previous");
  const before = centsOf(data.totals.previous.grossProfit) - lossBefore.total;
  const after = centsOf(data.totals.current.grossProfit) - lossNow.total;
  const lotsOf = (id: string) => impact?.products.find((product) => product.productId === id) ?? null;

  const perProduct: Record<"volume" | "price" | "cost" | "customerReturns", FactorProduct[]> = { volume: [], price: [], cost: [], customerReturns: [] };
  for (const item of data.items) {
    const f = productFactors(item);
    for (const key of ["volume", "price", "cost", "customerReturns"] as const) {
      if (f[key] !== 0n) perProduct[key].push({ id: item.id, name: item.name, cents: f[key], text: productText(key, item, lotsOf(item.id)) });
    }
  }
  const sum = (list: FactorProduct[]) => list.reduce((total, entry) => total + entry.cents, 0n);
  const salesChange = centsOf(data.totals.current.grossProfit) - centsOf(data.totals.previous.grossProfit);
  const totals: Record<FactorKey, bigint> = {
    volume: sum(perProduct.volume),
    cost: sum(perProduct.cost),
    customerReturns: sum(perProduct.customerReturns),
    price: 0n,
    vendorReturns: -(lossNow.vendor - lossBefore.vendor),
    scrap: -(lossNow.scrap - lossBefore.scrap),
  };
  // Whatever the products do not account for (none, normally) goes with the price, so the factors add up exactly.
  totals.price = salesChange - totals.volume - totals.cost - totals.customerReturns;

  const impactProducts = (key: "vendorReturns" | "scrap"): FactorProduct[] => (impact?.products ?? []).flatMap((product) => {
    const cents = key === "scrap"
      ? -(centsOf(product.loss.current.value) - centsOf(product.loss.previous.value))
      : -(centsOf(vendorOf(product).current.loss) - centsOf(vendorOf(product).previous.loss));
    return cents === 0n ? [] : [{ id: product.productId, name: product.productName, cents, text: impactText(key, product) }];
  });
  const lists: Record<FactorKey, FactorProduct[]> = { ...perProduct, vendorReturns: impactProducts("vendorReturns"), scrap: impactProducts("scrap") };

  const factors = (Object.keys(totals) as FactorKey[])
    .filter((key) => totals[key] !== 0n)
    .map((key) => {
      const cents = totals[key];
      // The products that moved the factor the way it went, the largest first.
      const products = lists[key].filter((entry) => (entry.cents > 0n) === (cents > 0n)).sort((a, b) => (abs(b.cents) > abs(a.cents) ? 1 : abs(b.cents) < abs(a.cents) ? -1 : 0));
      return { key, label: factorLabel(key, cents), cents, amount: fromCents(cents), text: products[0]?.text ?? "", products };
    })
    .sort((a, b) => (abs(b.cents) > abs(a.cents) ? 1 : abs(b.cents) < abs(a.cents) ? -1 : 0));

  return {
    before: fromCents(before),
    after: fromCents(after),
    change: fromCents(after - before),
    factors,
    stockLoss: {
      current: { scrap: fromCents(lossNow.scrap), vendor: fromCents(lossNow.vendor), total: fromCents(lossNow.total) },
      previous: { scrap: fromCents(lossBefore.scrap), vendor: fromCents(lossBefore.vendor), total: fromCents(lossBefore.total) },
    },
  };
}

/** "+1,2 triệu ₫" · "−350.000 ₫". */
export const signedMoney = (cents: bigint) => (cents > 0n ? `+${money(cents)}` : cents < 0n ? `−${money(-cents)}` : money(0n));

/** The one-sentence answer: "Kỳ này lãi 8,2 triệu ₫, giảm 1,5 triệu ₫ so với 30 ngày trước. Giảm chủ yếu vì bán ít hơn (−1,1 triệu ₫) và …". */
export function bridgeHeadline(bridge: ProfitBridge, days: number): string {
  const after = centsOf(bridge.after);
  const change = centsOf(bridge.change);
  const level = after < 0n ? `Kỳ này lỗ ${money(-after)}` : `Kỳ này lãi ${money(after)}`;
  if (change === 0n) return `${level}, không đổi so với ${days} ngày liền trước.`;
  const up = change > 0n;
  const drivers = bridge.factors.filter((factor) => (factor.cents > 0n) === up).slice(0, 2);
  const why = drivers.length
    ? ` ${up ? "Tăng" : "Giảm"} chủ yếu vì ${drivers.map((factor) => `${factor.label.charAt(0).toLocaleLowerCase("vi")}${factor.label.slice(1)} (${signedMoney(factor.cents)})`).join(" và ")}.`
    : "";
  return `${level}, ${up ? "tăng" : "giảm"} ${money(abs(change))} so với ${days} ngày liền trước.${why}`;
}

/** The main reason a product's profit moved, for the product list: its largest factor, with the lot behind it. */
export function mainReason(item: PerformanceProduct, impact: LotImpact | null | undefined): { label: string; tone: "good" | "bad" } | null {
  const f = productFactors(item);
  const lots = impact?.products.find((product) => product.productId === item.id) ?? null;
  const candidates: Array<[FactorKey, bigint]> = [
    ["volume", f.volume], ["price", f.price], ["cost", f.cost], ["customerReturns", f.customerReturns],
    ["vendorReturns", lots ? -(centsOf(vendorOf(lots).current.loss) - centsOf(vendorOf(lots).previous.loss)) : 0n],
    ["scrap", lots ? -(centsOf(lots.loss.current.value) - centsOf(lots.loss.previous.value)) : 0n],
  ];
  const [key, cents] = candidates.reduce((best, entry) => (abs(entry[1]) > abs(best[1]) ? entry : best));
  if (cents === 0n) return null;
  const stopped = key === "volume" && cents < 0n && lots?.lots.some((lot) => lot.stoppedOn) ? " · lô ngừng bán vì cận date" : "";
  return { label: `${factorLabel(key, cents)}${stopped}`, tone: cents > 0n ? "good" : "bad" };
}
