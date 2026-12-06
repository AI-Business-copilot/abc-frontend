import type { ExpiryThresholds, SkuThresholdLimits } from "@/api/ai-insights";
import { parseWhole } from "./settings-model";

export type ThresholdKey = keyof ExpiryThresholds;
export type ThresholdFields = Record<ThresholdKey, string>;

export const THRESHOLD_LABELS: Record<ThresholdKey, { label: string; title: string; hint: string; stage: "plan" | "discount" | "clearance" }> = {
  planDays: { label: "Bắt đầu lên kế hoạch khi còn", title: "Lên kế hoạch", stage: "plan", hint: "Báo sớm khi lô có nguy cơ bán không kịp; chưa cần giảm giá." },
  discountDays: { label: "Nên giảm giá khi còn", title: "Giảm giá", stage: "discount", hint: "Bắt đầu khuyến mãi theo lô để bán bớt. Phải ít hơn mốc lên kế hoạch." },
  clearanceDays: { label: "Mốc xử lý khi còn", title: "Xử lý", stage: "clearance", hint: "Ngừng bán lô: trả nhà cung cấp, không được thì cách ly. Phải ít hơn mốc giảm giá." },
};
export const THRESHOLD_KEYS: ThresholdKey[] = ["planDays", "discountDays", "clearanceDays"];

/** The text boxes of a SKU's own thresholds; a threshold it does not set is left empty. */
export const fieldsOf = (override: Record<ThresholdKey, number | null>): ThresholdFields => ({
  planDays: override.planDays === null ? "" : String(override.planDays),
  discountDays: override.discountDays === null ? "" : String(override.discountDays),
  clearanceDays: override.clearanceDays === null ? "" : String(override.clearanceDays),
});

export interface FieldCheck {
  errors: Partial<Record<ThresholdKey | "form", string>>;
  /** The thresholds to send; null while anything is wrong. */
  values: Partial<ExpiryThresholds> | null;
}

/** The same rules the server enforces, so a mistake shows next to the box. The server stays the final check. */
export function checkFields(fields: ThresholdFields, defaults: ExpiryThresholds, limits: SkuThresholdLimits): FieldCheck {
  const errors: FieldCheck["errors"] = {};
  const values: Partial<ExpiryThresholds> = {};
  for (const key of THRESHOLD_KEYS) {
    const text = fields[key].trim();
    if (text === "") continue;
    const value = parseWhole(text);
    const { min, max } = limits[key];
    if (value === null) errors[key] = "Chỉ nhập số nguyên, không dùng dấu âm, dấu chấm hay dấu phẩy.";
    else if (value < min || value > max) errors[key] = `Nhập từ ${min} đến ${max} ngày.`;
    else values[key] = value;
  }
  if (Object.keys(errors).length === 0 && Object.keys(values).length === 0) errors.form = "Hãy nhập ít nhất một mốc, hoặc dùng mốc mặc định của cửa hàng.";
  if (Object.keys(errors).length === 0) {
    const plan = values.planDays ?? defaults.planDays;
    const discount = values.discountDays ?? defaults.discountDays;
    const clearance = values.clearanceDays ?? defaults.clearanceDays;
    const note = (key: ThresholdKey) => (values[key] === undefined ? " (mặc định của cửa hàng)" : "");
    if (discount >= plan) errors.discountDays = `Mốc giảm giá ${discount} ngày phải ít hơn mốc lên kế hoạch${note("planDays")} ${plan} ngày.`;
    else if (clearance >= discount) errors.clearanceDays = `Mốc xử lý ${clearance} ngày phải ít hơn mốc giảm giá${note("discountDays")} ${discount} ngày.`;
  }
  return { errors, values: Object.keys(errors).length === 0 ? values : null };
}

/** "lên kế hoạch ≤180 ngày · giảm giá ≤90 · xử lý ≤30" */
export const thresholdsText = (value: ExpiryThresholds) => `lên kế hoạch ≤${value.planDays} ngày · giảm giá ≤${value.discountDays} · xử lý ≤${value.clearanceDays}`;

/** "90 ngày (3 tháng)" when the days make whole months of 30, so an owner who thinks in months can follow. */
export const daysText = (days: number) => (days >= 30 && days % 30 === 0 ? `${days} ngày (${days / 30} tháng)` : `${days} ngày`);

/** The thresholds in force while editing: what is typed when valid, otherwise the shop's default. */
export function effectiveThresholds(fields: ThresholdFields, defaults: ExpiryThresholds): ExpiryThresholds {
  const pick = (key: ThresholdKey) => (fields[key].trim() === "" ? null : parseWhole(fields[key].trim())) ?? defaults[key];
  return { planDays: pick("planDays"), discountDays: pick("discountDays"), clearanceDays: pick("clearanceDays") };
}
