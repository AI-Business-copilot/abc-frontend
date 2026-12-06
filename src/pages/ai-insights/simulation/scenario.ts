import type { SimulationBasis, SimulationInputs, SimulationResult, BreakEven } from "@/api/profit-simulation";
import { posMoney, dayOffset } from "../pos-format";
import { centsOf, compactMoney, direction, fromCents } from "../sales/format";

export type Horizon = 7 | 14 | 28;
export const HORIZONS: Horizon[] = [7, 14, 28];
export const MAX_QUANTITY = 1_000_000;

export type FieldKey = "quantity" | "price" | "discountPercent" | "unitCost";
export type Draft = Record<FieldKey, string>;
export const FIELD_KEYS: FieldKey[] = ["price", "discountPercent", "quantity", "unitCost"];

type FieldSpec = { label: string; unit: string; limit: bigint };
export const FIELDS: Record<FieldKey, FieldSpec> = {
  quantity: { label: "Số lượng dự kiến bán", unit: "cái", limit: 1_000_000n },
  price: { label: "Giá bán", unit: "₫", limit: 10_000_000_000n },
  discountPercent: { label: "Giảm giá", unit: "%", limit: 100n },
  unitCost: { label: "Giá vốn", unit: "₫", limit: 10_000_000_000n },
};
export const EXTRA_COST_LIMIT = 1_000_000_000_000n;

/**
 * Reads what a Vietnamese user types: "." groups thousands ("103.500"), "," starts decimals ("7,5").
 * Returns a canonical two-decimal string, or null when it is not a valid non-negative number.
 */
export function parseNumber(text: string): string | null {
  let value = text.trim().replace(/\s/g, "");
  if (!value) return null;
  if (value.includes(",")) value = value.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(value)) value = value.replace(/\./g, "");
  if (!/^\d{1,13}(\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return `${BigInt(whole)}.${fraction.padEnd(2, "0")}`;
}

/** "100000.00" → "100000", "7.50" → "7,5": the text shown in an input. */
export function toInputText(canonical: string): string {
  const [whole, fraction] = canonical.split(".");
  const decimal = (fraction ?? "").replace(/0+$/, "");
  return decimal ? `${whole},${decimal}` : whole;
}

/** "45.00" → "45", "12.50" → "12,5", with thousands separators. */
export function formatNumber(canonical: string): string {
  const [whole, fraction = ""] = canonical.split(".");
  const decimal = fraction.replace(/0+$/, "");
  return `${BigInt(whole).toLocaleString("vi-VN")}${decimal ? `,${decimal}` : ""}`;
}

const withinLimit = (canonical: string, limit: bigint) => centsOf(canonical) <= limit * 100n;

export type ParsedDraft = { ok: true; values: Draft } | { ok: false; field: FieldKey; message: string };

export function parseDraft(draft: Draft): ParsedDraft {
  const values = {} as Draft;
  for (const key of FIELD_KEYS) {
    const spec = FIELDS[key];
    const parsed = parseNumber(draft[key]);
    if (parsed === null) {
      return { ok: false, field: key, message: draft[key].trim() === "" ? `Hãy nhập ${spec.label.toLocaleLowerCase("vi")}.` : `${spec.label} phải là số không âm, tối đa 2 chữ số thập phân.` };
    }
    if (!withinLimit(parsed, spec.limit)) return { ok: false, field: key, message: `${spec.label} không được vượt ${spec.limit.toLocaleString("vi-VN")}${spec.unit === "%" ? "%" : ""}.` };
    values[key] = parsed;
  }
  return { ok: true, values };
}

/** Empty means "no extra cost"; anything else must be a valid amount. */
export function parseExtraCost(text: string): { ok: true; value: string | null } | { ok: false; message: string } {
  if (text.trim() === "") return { ok: true, value: null };
  const parsed = parseNumber(text);
  if (parsed === null) return { ok: false, message: "Chi phí phát sinh phải là số không âm, tối đa 2 chữ số thập phân." };
  if (!withinLimit(parsed, EXTRA_COST_LIMIT)) return { ok: false, message: `Chi phí phát sinh không được vượt ${EXTRA_COST_LIMIT.toLocaleString("vi-VN")}.` };
  return { ok: true, value: parsed };
}

export const toInputs = (values: Draft, expense: string | null): SimulationInputs => ({ ...values, operatingExpense: expense });

export type QuantitySource = "response" | "forecast" | "recent" | "none";
export type BaselineInfo = { draft: Draft; source: QuantitySource; forecastTooLarge: boolean };

/** The discounts the price-response model can estimate; outside them the quantity is the owner's guess. */
export const MODEL_DISCOUNT_MIN = 10;
export const MODEL_DISCOUNT_MAX = 50;
export const withinModel = (discountPercent: number) => discountPercent >= MODEL_DISCOUNT_MIN && discountPercent <= MODEL_DISCOUNT_MAX;

export function forecastQuantity(basis: SimulationBasis, days: Horizon): string | null {
  if (basis.forecast.status !== "READY") return null;
  const { d7, d14, d28 } = basis.forecast.totals;
  return days === 7 ? d7 : days === 14 ? d14 : d28;
}

/**
 * The reference the owner compares against: today's list price and cost, plus the best available quantity. When the
 * price table is ready its no-discount row is the reference, without a discount, so every row of the table and the
 * scenario are measured against the same estimate.
 */
export function systemBaseline(basis: SimulationBasis, days: Horizon, responseUnits: number | null = null): BaselineInfo {
  const price = toInputText(basis.variant.basePrice);
  const unitCost = toInputText(basis.variant.costPrice);
  if (responseUnits !== null && Number.isFinite(responseUnits) && responseUnits >= 0 && Math.round(responseUnits) <= MAX_QUANTITY) {
    return { draft: { quantity: String(Math.round(responseUnits)), price, discountPercent: "0", unitCost }, source: "response", forecastTooLarge: false };
  }
  const forecast = forecastQuantity(basis, days);
  const rounded = forecast === null ? null : Math.round(Number(forecast));
  const forecastTooLarge = rounded !== null && rounded > MAX_QUANTITY;
  const recent = Math.round((basis.recent.unitsSold / basis.recent.days) * days);
  let quantity = "";
  let source: QuantitySource = "none";
  if (rounded !== null && !forecastTooLarge) { quantity = String(rounded); source = "forecast"; }
  else if (recent > 0 && recent <= MAX_QUANTITY) { quantity = String(recent); source = "recent"; }
  const recentDiscount = basis.recent.unitsSold > 0 && basis.recent.discountPercent !== null && Number(basis.recent.discountPercent) > 0 && Number(basis.recent.discountPercent) <= 100
    ? basis.recent.discountPercent : null;
  return {
    draft: { quantity, price, discountPercent: recentDiscount === null ? "0" : toInputText(recentDiscount), unitCost },
    source, forecastTooLarge,
  };
}

export type PresetId = "discount10" | "discount20" | "price5";
/** Quick tries: discounts the model can estimate, and a small price rise. A guessed extra quantity is not offered: the price table gives the quantity. */
export const PRESETS: Array<{ id: PresetId; label: string; apply: (base: Draft) => Partial<Draft> }> = [
  { id: "discount10", label: "Giảm giá 10%", apply: () => ({ discountPercent: "10" }) },
  { id: "discount20", label: "Giảm giá 20%", apply: () => ({ discountPercent: "20" }) },
  { id: "price5", label: "Tăng giá 5%", apply: (base) => ({ price: toInputText(fromCents((centsOf(base.price) * 105n + 50n) / 100n)) }) },
];

/** Presets are measured against the parsed baseline; a discount preset must go beyond the discount already given. */
export function presetAvailable(id: PresetId, base: ParsedDraft): boolean {
  if (!base.ok) return false;
  const target = PRESETS.find((preset) => preset.id === id)!.apply(base.values).discountPercent;
  return target === undefined || Number(base.values.discountPercent) < Number(target);
}

/** The quantities sent for the calculation: never more than the stock that can be sold now (goods on the way are left out). */
export function capToStock(values: Draft, sellable: number): { values: Draft; capped: boolean } {
  const limit = Math.max(0, Math.floor(sellable));
  if (!(Number(values.quantity) > limit)) return { values, capped: false };
  return { values: { ...values, quantity: `${limit}.00` }, capped: true };
}

/** What the price table expects to sell at a discount, within the stock: what “Thử mức này” fills in. */
export type TableQuantity = { discountPercent: number; quantity: number };

/**
 * The table's quantity for the scenario's discount when the quantity typed is clearly different from it (more than one
 * unit and more than 10%), so the owner knows the result no longer follows the estimate. Null when it agrees, or when
 * the table has no row for that discount.
 */
export function tableMismatch(scenario: ParsedDraft, table: readonly TableQuantity[]): TableQuantity | null {
  if (!scenario.ok) return null;
  const row = table.find((item) => item.discountPercent === Number(scenario.values.discountPercent));
  if (!row) return null;
  const typed = Number(scenario.values.quantity);
  const gap = Math.abs(typed - row.quantity);
  return gap > 1 && gap > row.quantity * 0.1 ? row : null;
}

/**
 * Opens the promotions form for the whole product with this scenario's discount and period. Null when there is no new
 * discount to launch, when the discount is outside what the model can estimate, or when it does not improve profit.
 */
export function promotionLink(basis: SimulationBasis, baseline: Draft, scenario: Draft, days: number, improves = true): string | null {
  const discount = Number(scenario.discountPercent);
  if (!improves || !(discount > Number(baseline.discountPercent)) || !withinModel(discount)) return null;
  const params = new URLSearchParams({
    new: "1", type: "PERCENTAGE", value: String(discount), scope: "PRODUCT", product: basis.variant.templateId,
    name: `Giảm ${formatNumber(scenario.discountPercent)}% ${basis.variant.name}`,
    from: dayOffset(basis.today, 1), to: dayOffset(basis.today, days),
  });
  return `/promotions?${params}`;
}

export function presetActive(id: PresetId, base: ParsedDraft, scenario: ParsedDraft): boolean {
  if (!base.ok || !scenario.ok) return false;
  const changes = PRESETS.find((preset) => preset.id === id)!.apply(base.values);
  return (Object.entries(changes) as Array<[FieldKey, string]>).every(([key, text]) => parseNumber(text) === scenario.values[key]);
}

const number = (canonical: string) => Number(canonical);
const percentText = (value: number) => `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
const relative = (from: string, to: string) => (number(from) > 0 ? ((number(to) - number(from)) / number(from)) * 100 : null);

/** What the owner changed, in the order they think about it: price, discount, quantity, cost. */
export function describeChanges(base: Draft, scenario: Draft): string[] {
  const changes: string[] = [];
  if (base.price !== scenario.price) {
    const pct = relative(base.price, scenario.price);
    const up = number(scenario.price) >= number(base.price);
    changes.push(`${up ? "tăng" : "giảm"} giá bán${pct === null ? "" : ` ${percentText(Math.abs(pct))}`} (${up ? "lên" : "xuống"} ${posMoney(scenario.price)})`);
  }
  if (base.discountPercent !== scenario.discountPercent) {
    changes.push(number(scenario.discountPercent) === 0 ? "bỏ giảm giá" : `giảm giá ${formatNumber(scenario.discountPercent)}%`);
  }
  if (base.quantity !== scenario.quantity) changes.push(`bán ${formatNumber(scenario.quantity)} thay vì ${formatNumber(base.quantity)}`);
  if (base.unitCost !== scenario.unitCost) {
    const pct = relative(base.unitCost, scenario.unitCost);
    changes.push(`giá vốn ${number(scenario.unitCost) >= number(base.unitCost) ? "tăng" : "giảm"}${pct === null ? "" : ` ${percentText(Math.abs(pct))}`}`);
  }
  return changes;
}

export type Headline = { title: string; detail: string | null; tone: "up" | "down" | "flat" };

export function headline(result: SimulationResult, changes: string[], days: number): Headline {
  const gross = result.changes.grossProfit;
  const dir = direction(gross);
  const loss = centsOf(result.scenario.grossProfit) < 0n;
  const lossText = loss ? `Kịch bản này ước tính lỗ gộp ${compactMoney(fromCents(-centsOf(result.scenario.grossProfit)))} trong ${days} ngày.` : null;
  if (!changes.length) {
    return { title: "Chưa có gì thay đổi so với hiện tại", detail: lossText ?? "Hãy bấm một gợi ý nhanh hoặc sửa giá, giảm giá, số lượng để xem lợi nhuận gộp thay đổi thế nào.", tone: "flat" };
  }
  const cents = centsOf(gross.difference);
  const amount = compactMoney(fromCents(cents < 0n ? -cents : cents));
  const pct = gross.percent === null ? "" : ` (${Math.abs(Number(gross.percent)).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}%)`;
  const verb = dir === "flat" ? "không đổi" : `${dir === "up" ? "tăng" : "giảm"} ${amount}${pct}`;
  return { title: `Với ${changes.join(", ")}, lợi nhuận gộp ${verb} trong ${days} ngày tới.`, detail: lossText, tone: dir };
}

export type BreakEvenNote = { tone: "good" | "warn" | "info"; text: string };

export function breakEvenNote(even: BreakEven, scenarioQuantity: string, baselineQuantity: string): BreakEvenNote {
  if (even.status === "NOT_NEEDED") return { tone: "info", text: "Hiện tại chưa có lãi gộp nên chưa có mốc số lượng để so sánh." };
  if (even.status === "UNREACHABLE") return { tone: "warn", text: "Với giá và giá vốn mới, mỗi cái bán ra không có lãi nên dù bán nhiều đến đâu lợi nhuận gộp cũng không bằng hiện tại." };
  const needed = Number(even.quantity);
  const planned = Number(scenarioQuantity);
  const pct = even.increasePercent === null ? null : Number(even.increasePercent);
  const versus = pct === null || Math.abs(pct) < 0.05 ? "" : ` (${pct >= 0 ? "nhiều hơn" : "ít hơn"} ${Math.abs(pct).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}% so với mốc ${formatNumber(baselineQuantity)})`;
  const base = `Với giá và giá vốn mới, cần bán ít nhất ${needed.toLocaleString("vi-VN")} cái${versus} để lợi nhuận gộp không thấp hơn hiện tại.`;
  return planned >= needed
    ? { tone: "good", text: `${base} Số bạn dự kiến (${planned.toLocaleString("vi-VN")}) đã đủ.` }
    : { tone: "warn", text: `${base} Số bạn dự kiến (${planned.toLocaleString("vi-VN")}) còn thiếu ${(needed - planned).toLocaleString("vi-VN")}.` };
}

export type Warning = { id: string; tone: "warn" | "danger"; text: string; action?: { label: string; to: string } };

/** `requestedQuantity` is what the owner asked for before it was limited to the sellable stock. */
export function buildWarnings(basis: SimulationBasis, result: SimulationResult, scenario: Draft, requestedQuantity: string = scenario.quantity): Warning[] {
  const warnings: Warning[] = [];
  const quantity = Number(requestedQuantity);
  const { sellable, incoming } = basis.stock;
  if (quantity > sellable) {
    warnings.push({
      id: "stock", tone: "warn",
      text: `Số lượng dự kiến (${quantity.toLocaleString("vi-VN")}) vượt tồn có thể bán (${sellable.toLocaleString("vi-VN")}), nên kết quả chỉ tính trên ${Math.max(0, Math.floor(sellable)).toLocaleString("vi-VN")} cái.${incoming > 0 ? ` Hàng đang về (${incoming.toLocaleString("vi-VN")} cái) chưa được tính vì chưa chắc về kịp.` : ""}`,
      action: { label: "Xem gợi ý nhập hàng", to: `/app/replenishment?variant=${basis.variant.id}` },
    });
  }
  const discount = Number(scenario.discountPercent);
  if (discount > 0 && !withinModel(discount)) {
    warnings.push({
      id: "range", tone: "warn",
      text: `Mức giảm ${formatNumber(scenario.discountPercent)}% nằm ngoài khoảng hệ thống ước lượng được (${MODEL_DISCOUNT_MIN}–${MODEL_DISCOUNT_MAX}%), nên số lượng bán là số bạn tự đoán.`,
    });
  }
  const unitProfit = result.analysis.scenario.unitProfit;
  if (centsOf(unitProfit) < 0n) {
    const exact = result.analysis.floorPrice;
    const floor = exact === null ? null : fromCents(((centsOf(exact) + 99n) / 100n) * 100n);
    warnings.push({
      id: "loss", tone: "danger",
      text: `Mỗi cái bán ra lỗ ${posMoney(fromCents(-centsOf(unitProfit)))}: giá thực nhận ${posMoney(result.analysis.scenario.unitNetPrice)} thấp hơn giá vốn ${posMoney(scenario.unitCost)}.${floor ? ` Với mức giảm này, giá bán tối thiểu để không lỗ là ${posMoney(floor)}.` : ""}`,
    });
  }
  if (centsOf(scenario.unitCost) === 0n) warnings.push({ id: "cost", tone: "warn", text: "Giá vốn đang là 0 ₫ nên lợi nhuận có thể bị tính cao hơn thực tế. Hãy kiểm tra lại giá vốn." });
  if (basis.variant.isActive !== true) warnings.push({ id: "inactive", tone: "warn", text: "Mã hàng này hiện không được đánh dấu đang bán. Hãy kiểm tra trước khi dựa vào kết quả." });
  return warnings;
}

export function marginPoints(result: SimulationResult): string | null {
  const { baseline, scenario } = result.analysis;
  if (baseline.marginPercent === null || scenario.marginPercent === null) return null;
  const diff = Number(scenario.marginPercent) - Number(baseline.marginPercent);
  if (Math.abs(diff) < 0.005) return "Không đổi";
  return `${diff > 0 ? "+" : "-"}${Math.abs(diff).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} điểm %`;
}

export const marginText = (value: string | null) => (value === null ? "Chưa tính được" : `${Number(value).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`);

export const SOURCE_TEXT: Record<QuantitySource, string> = {
  response: "Theo bảng ước lượng, mức không giảm giá",
  forecast: "Theo dự báo bán hàng của trợ lý",
  recent: "Theo mức bán thực tế 28 ngày qua (chưa có dự báo phù hợp)",
  none: "Chưa có dữ liệu để gợi ý số lượng, hãy tự nhập",
};
