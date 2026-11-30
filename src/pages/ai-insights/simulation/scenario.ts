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

export type QuantitySource = "forecast" | "recent" | "none";
export type BaselineInfo = { draft: Draft; source: QuantitySource; forecastTooLarge: boolean };

export function forecastQuantity(basis: SimulationBasis, days: Horizon): string | null {
  if (basis.forecast.status !== "READY") return null;
  const { d7, d14, d28 } = basis.forecast.totals;
  return days === 7 ? d7 : days === 14 ? d14 : d28;
}

/** The reference the owner compares against: today's list price and cost, plus the best available quantity. */
export function systemBaseline(basis: SimulationBasis, days: Horizon): BaselineInfo {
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
    draft: { quantity, price: toInputText(basis.variant.basePrice), discountPercent: recentDiscount === null ? "0" : toInputText(recentDiscount), unitCost: toInputText(basis.variant.costPrice) },
    source, forecastTooLarge,
  };
}

export type PresetId = "discount5" | "discount10" | "price5" | "quantity20";
export const PRESETS: Array<{ id: PresetId; label: string; apply: (base: Draft) => Partial<Draft> }> = [
  { id: "discount5", label: "Giảm giá 5%", apply: () => ({ discountPercent: "5" }) },
  { id: "discount10", label: "Giảm giá 10%", apply: () => ({ discountPercent: "10" }) },
  { id: "price5", label: "Tăng giá 5%", apply: (base) => ({ price: toInputText(fromCents((centsOf(base.price) * 105n + 50n) / 100n)) }) },
  { id: "quantity20", label: "Bán thêm 20%", apply: (base) => ({ quantity: String(Math.min(MAX_QUANTITY, Math.ceil(Number(base.quantity) * 1.2))) }) },
];

/** Presets are measured against the parsed baseline; without a quantity there is nothing to scale, and a discount preset must go beyond the discount already given. */
export function presetAvailable(id: PresetId, base: ParsedDraft): boolean {
  if (!base.ok) return false;
  if (id === "quantity20") return Number(base.values.quantity) > 0;
  const target = PRESETS.find((preset) => preset.id === id)!.apply(base.values).discountPercent;
  return target === undefined || Number(base.values.discountPercent) < Number(target);
}

/** Opens the promotions form for the whole product with this scenario's discount and period. Null when there is no new discount to launch. */
export function promotionLink(basis: SimulationBasis, baseline: Draft, scenario: Draft, days: number): string | null {
  const discount = Number(scenario.discountPercent);
  if (!(discount > Number(baseline.discountPercent)) || discount > 100) return null;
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

export function buildWarnings(basis: SimulationBasis, result: SimulationResult, scenario: Draft): Warning[] {
  const warnings: Warning[] = [];
  const quantity = Number(scenario.quantity);
  const { sellable, incoming } = basis.stock;
  if (quantity > sellable) {
    const missing = quantity - sellable;
    warnings.push({
      id: "stock", tone: "warn",
      text: `Số lượng dự kiến (${quantity.toLocaleString("vi-VN")}) vượt tồn có thể bán (${sellable.toLocaleString("vi-VN")}${incoming > 0 ? `, đang về thêm ${incoming.toLocaleString("vi-VN")}` : ""}). Cần chuẩn bị thêm ít nhất ${missing.toLocaleString("vi-VN")} cái.`,
      action: { label: "Xem gợi ý nhập hàng", to: `/app/replenishment?variant=${basis.variant.id}` },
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
  forecast: "Theo dự báo bán hàng của trợ lý",
  recent: "Theo mức bán thực tế 28 ngày qua (chưa có dự báo phù hợp)",
  none: "Chưa có dữ liệu để gợi ý số lượng, hãy tự nhập",
};
