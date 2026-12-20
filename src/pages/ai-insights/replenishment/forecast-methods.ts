import type { ComparedMethod, MethodComparison } from "@/api/ai-insights";

export const METHOD_LABELS: Record<ComparedMethod, string> = {
  SERVED: "Dự báo đang dùng (AI + yếu tố riêng của cửa hàng)",
  MODEL: "Mô hình AI",
  WEEKDAY_MEAN: "Mức bán ngày thường",
  MEAN_28: "Trung bình 28 ngày",
  SES: "Làm mượt mũ (SES)",
  CROSTON_SBA: "Croston-SBA (cho hàng bán thưa)",
};

/** The model alone, once the forecast as served is listed beside it. */
const MODEL_ALONE = "Mô hình AI gốc (chưa áp yếu tố riêng)";

export interface MethodExplanation { what: string; use?: string; how?: string }

/** What each method is, what it is compared for and how it forecasts, for the third layer of the method tables. */
export function methodExplanation(method: ComparedMethod, alone = false): MethodExplanation {
  if (method === "MODEL" && alone) {
    return {
      what: "Kết quả của mô hình AI trước khi điều chỉnh theo đặc điểm bán hàng riêng của cửa hàng.",
      use: "Đặt cạnh dự báo đang dùng để thấy các điều chỉnh riêng của cửa hàng có giúp dự báo sát hơn hay không.",
      how: "Giống mô hình AI, chỉ khác là chưa nhân các hệ số học từ số liệu bán hàng của cửa hàng.",
    };
  }
  return METHOD_EXPLANATIONS[method];
}

const METHOD_EXPLANATIONS: Record<ComparedMethod, MethodExplanation> = {
  SERVED: {
    what: "Con số dự báo cửa hàng đang thấy: kết quả của mô hình AI sau khi điều chỉnh theo đặc điểm bán hàng riêng của cửa hàng và theo sai lệch của các tuần trước.",
    use: "Là dự báo dùng để tính đề xuất nhập hàng.",
    how: "Mô hình AI dự báo trước, rồi nhân thêm các hệ số học từ số liệu bán hàng của chính cửa hàng (khuyến mãi, dịp lễ, thứ trong tuần) và mức điều chỉnh khi dự báo liên tục lệch về một phía.",
  },
  MODEL: {
    what: "Mô hình học máy (LightGBM) học cách số lượng bán thay đổi theo thứ trong tuần, khuyến mãi, dịp lễ và diễn biến bán hàng gần đây.",
    use: "Phương pháp chính khi mặt hàng có đủ số liệu bán hàng.",
    how: "Mô hình được huấn luyện trước trên dữ liệu bán hàng của nhiều mặt hàng, rồi dùng số liệu bán gần đây của mặt hàng này để dự báo từng ngày trong 28 ngày tới.",
  },
  WEEKDAY_MEAN: {
    what: "Dự báo mỗi ngày bằng số lượng bán trung bình của đúng thứ đó trong tuần: thứ Hai lấy trung bình các thứ Hai, thứ Bảy lấy trung bình các thứ Bảy.",
    use: "Một phương pháp đơn giản dùng làm mốc: mô hình AI chỉ đáng dùng khi sát hơn mốc này.",
    how: "Lấy trung bình theo từng thứ trong 8 tuần gần nhất, chỉ tính những ngày không khuyến mãi và còn hàng; thứ nào có ít ngày thì được kéo gần về mức trung bình chung.",
  },
  MEAN_28: {
    what: "Dự báo mỗi ngày bằng số lượng bán trung bình mỗi ngày của 28 ngày gần nhất.",
    use: "Phương pháp dự phòng khi mặt hàng chưa đủ số liệu cho mô hình AI, đồng thời là một mốc so sánh.",
    how: "Lấy mức bán trung bình mỗi ngày trong 28 ngày gần nhất, nhân với số ngày cửa hàng mở trong kỳ. Tính cả ngày khuyến mãi, không phân biệt thứ trong tuần.",
  },
  SES: {
    what: "Dự báo bằng mức bán gần đây, trong đó ngày càng gần hiện tại càng được tính nặng hơn.",
    use: "Một mốc so sánh cho mặt hàng có mức bán thay đổi dần theo thời gian.",
    how: "Đi qua từng ngày, mức dự báo được cập nhật bằng 20% số bán của ngày đó cộng 80% mức dự báo trước đó. Mức cuối cùng được dùng cho các ngày tới.",
  },
  CROSTON_SBA: {
    what: "Phương pháp dành cho hàng bán thưa, có nhiều ngày không bán được cái nào.",
    use: "Một mốc so sánh cho mặt hàng bán không đều.",
    how: "Ước tính riêng hai thứ: mỗi lần bán được bao nhiêu và bao lâu mới có một lần bán, rồi chia cho nhau để ra mức bán mỗi ngày, có hiệu chỉnh giảm nhẹ để không dự báo quá cao.",
  },
};

/** Products needed before the comparison is shown at all: below this a few products decide it. */
export const MIN_PRODUCTS = 5;
/** Two pooled errors closer than this are called equal. */
const EQUAL_GAP = 0.01;

const percent = (value: number) => `${Math.round(value * 100)}%`;

/** Below this share of what sold, the forecasts are not said to lean either way (the same rule as the bias card). */
export const LEAN_SHARE = 0.05;

/** A lean as the method tables show it: the signed share with its direction, or none below 5%. */
export const leanText = (share: number) => Math.abs(share) < LEAN_SHARE ? "Không lệch hẳn" : `${share > 0 ? "+" : "−"}${percent(Math.abs(share))} (${share > 0 ? "cao hơn" : "thấp hơn"})`;
const isSimple = (method: ComparedMethod) => method !== "MODEL" && method !== "SERVED";

export function methodRows(comparison: MethodComparison) {
  const served = comparison.methods.some((entry) => entry.method === "SERVED");
  return comparison.methods.map((entry, index) => ({
    method: entry.method,
    label: entry.method === "MODEL" && served ? MODEL_ALONE : METHOD_LABELS[entry.method],
    explain: methodExplanation(entry.method, served),
    error: percent(entry.wape),
    lean: leanText(entry.bias),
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
  return `${head}${corrections} So với mức bán ngày thường, từng sản phẩm: ${who} sát hơn ở ${better}, tương đương ở ${equal}, kém hơn ở ${worse} sản phẩm.${fallback}`;
}
