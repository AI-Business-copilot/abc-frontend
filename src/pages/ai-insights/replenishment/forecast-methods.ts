import type { ComparedMethod, MethodComparison } from "@/api/ai-insights";

export const METHOD_LABELS: Record<ComparedMethod, string> = {
  SERVED: "Dự báo đang dùng (AI + yếu tố riêng của cửa hàng)",
  MODEL: "Mô hình AI",
  WEEKDAY_MEAN: "Mức bán thường lệ theo thứ",
  MEAN_28: "Trung bình 28 ngày",
  SES: "Làm mượt mũ (SES)",
  CROSTON_SBA: "Croston-SBA (cho hàng bán thưa)",
};

/** The model alone, once the forecast as served is listed beside it. */
const MODEL_ALONE = "Mô hình AI gốc (chưa áp yếu tố riêng)";

/** Products needed before the comparison is shown at all: below this a few products decide it. */
export const MIN_PRODUCTS = 5;
/** Two pooled errors closer than this are called equal. */
const EQUAL_GAP = 0.01;

const percent = (value: number) => `${Math.round(value * 100)}%`;
const isSimple = (method: ComparedMethod) => method !== "MODEL" && method !== "SERVED";

export function methodRows(comparison: MethodComparison) {
  const served = comparison.methods.some((entry) => entry.method === "SERVED");
  return comparison.methods.map((entry, index) => ({
    method: entry.method,
    label: entry.method === "MODEL" && served ? MODEL_ALONE : METHOD_LABELS[entry.method],
    error: percent(entry.wape),
    lean: Math.abs(entry.bias) < 0.03 ? "sát" : `${entry.bias > 0 ? "cao hơn" : "thấp hơn"} ${percent(Math.abs(entry.bias))}`,
    best: index === 0,
  }));
}

/**
 * The headline: how the forecast the owner gets did against the best simple method, what the shop's own corrections changed
 * (measured on weeks they were not learned from), and product by product against the usual sales.
 */
export function methodSummary(comparison: MethodComparison): string | null {
  if (comparison.products < MIN_PRODUCTS) return null;
  const served = comparison.methods.find((entry) => entry.method === "SERVED");
  const model = comparison.methods.find((entry) => entry.method === "MODEL");
  const lead = served ?? model;
  const rival = comparison.methods.filter((entry) => isSimple(entry.method))[0];
  if (!lead || !rival) return null;
  const name = served ? "Dự báo đang dùng" : "Mô hình AI";
  const rivalName = METHOD_LABELS[rival.method].toLowerCase();
  const gap = rival.wape - lead.wape;
  const head = Math.abs(gap) <= EQUAL_GAP
    ? `${name} sai lệch tương đương phương pháp đơn giản tốt nhất (${rivalName}).`
    : gap > 0
      ? `${name} sai lệch ít hơn phương pháp đơn giản tốt nhất (${rivalName}) khoảng ${percent(gap / rival.wape)}.`
      : `${name} đang sai lệch nhiều hơn ${rivalName} khoảng ${percent(-gap / rival.wape)}.`;
  let corrections = "";
  if (served && model) {
    const change = model.wape - served.wape;
    corrections = Math.abs(change) <= EQUAL_GAP
      ? " Các yếu tố riêng của cửa hàng chưa làm sai lệch thay đổi đáng kể."
      : change > 0
        ? ` Các yếu tố riêng của cửa hàng giảm sai lệch từ ${percent(model.wape)} (AI gốc) xuống ${percent(served.wape)}.`
        : ` Các yếu tố riêng của cửa hàng đang làm sai lệch tăng từ ${percent(model.wape)} (AI gốc) lên ${percent(served.wape)}.`;
  }
  const { better, equal, worse } = comparison.versusReference;
  const who = served ? "dự báo đang dùng" : "AI";
  const fallback = comparison.fallbackProducts
    ? ` ${comparison.fallbackProducts} sản phẩm bán quá ít hoặc thiếu dữ liệu đang dùng trung bình 28 ngày thay cho AI.`
    : "";
  return `${head}${corrections} So với mức bán thường lệ, từng sản phẩm: ${who} sát hơn ở ${better}, tương đương ở ${equal}, kém hơn ở ${worse} sản phẩm.${fallback}`;
}
