import type { SellingPricePolicy } from "@/api/selling-price-policy";

export type PriceNumberRules = {
  label: string;
  required?: boolean;
  positive?: boolean;
  maximum?: string;
  inclusiveMaximum?: boolean;
};
export type PriceNumberField = "rate" | "referenceCost" | "referencePrice" | "fixedCost" | "feeRate" | "targetRate" | "cost" | "listPrice" | "discountRate";
export type PriceInputErrors = Partial<Record<PriceNumberField, string>>;

const precision = 10n ** 12n;
const scaled = (value: string) => {
  const [integer, fraction = ""] = value.split(".");
  return BigInt(integer) * precision + BigInt(fraction.padEnd(12, "0"));
};

export function priceNumberError(value: string | number | null | undefined, rules: PriceNumberRules): string {
  const raw = String(value ?? "");
  if (!raw) return rules.required ? `Vui lòng nhập ${rules.label.toLocaleLowerCase("vi-VN")}.` : "";
  if (raw.startsWith("-") || raw.startsWith("−")) return `${rules.label} không được là số âm.`;
  if (raw.length > 64) return `${rules.label} vượt giới hạn cho phép.`;
  if (!/^\d+(\.\d+)?$/.test(raw)) return `${rules.label} phải là số hợp lệ, ví dụ 10 hoặc 10.5; không nhập chữ hay ký hiệu.`;
  if ((raw.split(".")[1]?.length ?? 0) > 12) return `${rules.label} chỉ được có tối đa 12 chữ số sau dấu thập phân.`;
  const number = scaled(raw);
  if (rules.positive && number === 0n) return `${rules.label} phải lớn hơn 0.`;
  const maximum = rules.maximum ?? "10000000000";
  const limit = scaled(maximum);
  if (rules.inclusiveMaximum ? number > limit : number >= limit) {
    const formatted = Number(maximum).toLocaleString("vi-VN");
    return `${rules.label} phải ${rules.inclusiveMaximum ? "không vượt quá" : "nhỏ hơn"} ${formatted}${maximum === "100" || maximum === "100000" ? "%" : "đ"}.`;
  }
  return "";
}

export function sellingPriceNumberRules(policy: SellingPricePolicy, deriveRate = false): Record<PriceNumberField, PriceNumberRules> {
  return {
    rate: { label: policy.mode === "MARGIN" ? "Lãi trên giá bán" : policy.mode === "SUPPLIER" ? "Tỷ lệ cộng dự phòng" : "Tỷ lệ cộng trên tiền nhập", required: !deriveRate && (policy.mode === "MARKUP" || policy.mode === "MARGIN"), maximum: policy.mode === "MARGIN" ? "100" : "100000" },
    referenceCost: { label: "Giá nhập mẫu", required: deriveRate, positive: deriveRate },
    referencePrice: { label: "Giá bán mẫu", required: deriveRate },
    fixedCost: { label: "Chi phí thêm mỗi sản phẩm", required: true },
    feeRate: { label: "Tổng phí trên giá bán", required: true, maximum: "100" },
    targetRate: { label: "Lãi mong muốn trên giá bán", required: true, maximum: "100" },
    cost: { label: "Tiền nhập tính thử" },
    listPrice: { label: "Giá niêm yết nhà cung cấp" },
    discountRate: { label: "Chiết khấu", maximum: "100", inclusiveMaximum: true },
  };
}

export function validateSellingPriceInputs(policy: SellingPricePolicy, extra: { cost?: string; listPrice?: string; discountRate?: string } = {}, deriveRate = false): PriceInputErrors {
  const rules = sellingPriceNumberRules(policy, deriveRate);
  const errors: PriceInputErrors = {};
  const values: Partial<Record<PriceNumberField, string | null>> = {
    rate: policy.rate, referenceCost: policy.referenceCost, referencePrice: policy.referencePrice,
    fixedCost: policy.fixedCost, feeRate: policy.feeRate, targetRate: policy.targetRate, ...extra,
  };
  if (extra.listPrice || extra.discountRate) {
    rules.listPrice.required = true; rules.discountRate.required = true;
    values.listPrice ??= ""; values.discountRate ??= "";
  }
  for (const key of Object.keys(values) as PriceNumberField[]) {
    const error = priceNumberError(values[key], rules[key]);
    if (error) errors[key] = error;
  }
  if (policy.mode === "COST_PLUS" && !errors.feeRate && !errors.targetRate && scaled(policy.feeRate) + scaled(policy.targetRate) >= scaled("100")) {
    errors.feeRate = errors.targetRate = "Tổng phí và lãi mong muốn phải nhỏ hơn 100% giá bán.";
  }
  if (deriveRate && !errors.referenceCost && !errors.referencePrice && scaled(policy.referencePrice!) < scaled(policy.referenceCost!)) {
    errors.referencePrice = "Giá bán mẫu phải lớn hơn hoặc bằng giá nhập mẫu để tính tỷ lệ không âm.";
  }
  return errors;
}

export const priceValidationMessages = (errors: PriceInputErrors) => [...new Set(Object.values(errors).filter((message): message is string => Boolean(message)))];
