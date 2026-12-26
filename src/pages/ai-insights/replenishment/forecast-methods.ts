import type { ComparedMethod, MethodComparison } from "@/api/ai-insights";

export const METHOD_LABELS: Record<ComparedMethod, string> = {
  SERVED: "Dự báo đang dùng",
  MODEL: "Mô hình AI",
  WEEKDAY_MEAN: "Mức bán ngày thường",
  MEAN_28: "Trung bình 28 ngày",
  SES: "Làm mượt mũ (SES)",
  CROSTON_SBA: "Croston-SBA",
};

/** The model alone, once the forecast as served is listed beside it. */
export const MODEL_ALONE = "Mô hình AI gốc";

export interface MethodExplanation { what: string; use?: string; how?: string; guide?: "quy-trinh-kiem-chung" }

/** What each method is, what it is compared for and how it forecasts, for the third layer of the method tables. */
export function methodExplanation(method: ComparedMethod, alone = false, byModel = true): MethodExplanation {
  if (method === "MODEL" && alone) {
    return {
      what: "Kết quả dự báo của mô hình AI trước khi áp dụng các yếu tố tự điều chỉnh của cửa hàng.",
      use: "So sánh với dự báo đang dùng để biết việc tự điều chỉnh có giúp dự báo sát thực tế hơn hay không.",
      how: "Mô hình AI dự báo dựa trên lịch sử bán hàng và các thông tin liên quan, chưa áp dụng thêm những hệ số tự điều chỉnh được học từ cửa hàng.",
      guide: "quy-trinh-kiem-chung",
    };
  }
  // A product forecast with the 28-day mean: the forecast in use is that mean, not the model.
  if (method === "SERVED" && !byModel) {
    return {
      what: "Kết quả dự báo cuối cùng mà cửa hàng đang sử dụng. Mặt hàng này đang dùng mức bán trung bình 28 ngày thay cho mô hình AI.",
      use: "Dùng để tính nhu cầu dự kiến, cảnh báo hết hàng và đề xuất nhập hàng.",
      how: "Lấy mức bán trung bình mỗi ngày trong 28 ngày gần nhất, rồi điều chỉnh mức bán nếu dự báo của các tuần trước liên tục lệch về một phía.",
      guide: "quy-trinh-kiem-chung",
    };
  }
  return { ...METHOD_EXPLANATIONS[method], guide: "quy-trinh-kiem-chung" };
}

const METHOD_EXPLANATIONS: Record<ComparedMethod, MethodExplanation> = {
  SERVED: {
    what: "Kết quả dự báo cuối cùng mà cửa hàng đang sử dụng, sau khi mô hình AI được điều chỉnh theo đặc điểm bán hàng riêng của cửa hàng.",
    use: "Dùng để tính nhu cầu dự kiến, cảnh báo hết hàng và đề xuất nhập hàng.",
    how: "Hệ thống tạo dự báo gốc bằng mô hình AI, sau đó áp dụng các yếu tố điều chỉnh đã đủ điều kiện sử dụng, chẳng hạn mức bán, thứ trong tuần, chu kỳ trong tháng, khuyến mãi và dịp lễ.",
  },
  MODEL: {
    what: "Mô hình học máy (LightGBM) học cách số lượng bán thay đổi theo thứ trong tuần, khuyến mãi, dịp lễ và diễn biến bán hàng gần đây.",
    use: "Phương pháp chính khi mặt hàng có đủ số liệu bán hàng.",
    how: "Mô hình được huấn luyện trước trên dữ liệu bán hàng của nhiều mặt hàng, rồi dùng số liệu bán gần đây của mặt hàng này để dự báo từng ngày trong 28 ngày tới.",
  },
  WEEKDAY_MEAN: {
    what: "Phương pháp dự báo dựa trên mức bán trung bình của từng thứ trong tuần. Ví dụ, mức bán dự kiến vào thứ Hai được tính từ các ngày thứ Hai trước đó.",
    use: "Là một mốc so sánh đơn giản để đánh giá liệu mô hình AI và các phương pháp khác có giúp dự báo sát thực tế hơn hay không.",
    how: "Tính mức bán trung bình của từng thứ trong 8 tuần gần nhất, chỉ sử dụng những ngày không khuyến mãi và còn hàng. Nếu một thứ có ít dữ liệu, hệ thống sẽ lấy mức bán gần hơn với mức trung bình chung.",
  },
  MEAN_28: {
    what: "Dự báo dựa trên số lượng bán trung bình mỗi ngày trong 28 ngày gần nhất.",
    use: "Là phương pháp dự phòng khi chưa đủ dữ liệu sử dụng mô hình AI, đồng thời là một mốc để so sánh chất lượng dự báo.",
    how: "Lấy số lượng bán trung bình mỗi ngày trong 28 ngày gần nhất, rồi nhân với số ngày cửa hàng dự kiến mở cửa trong kỳ dự báo. Không phân biệt thứ trong tuần và vẫn tính các ngày có khuyến mãi.",
  },
  SES: {
    what: "Phương pháp dự báo dựa trên mức bán trước đây, trong đó những ngày gần hiện tại có ảnh hưởng nhiều hơn những ngày xa hơn.",
    use: "Dùng làm mốc so sánh khi mặt hàng có mức bán thay đổi dần theo thời gian.",
    how: "Mỗi ngày, hệ thống cập nhật mức bán dự kiến bằng 20% số bán của ngày đó cộng với 80% mức ước tính trước đó. Mức ước tính cuối cùng được sử dụng để dự báo các ngày tiếp theo.",
  },
  CROSTON_SBA: {
    what: "Phương pháp dự báo dành cho mặt hàng bán không đều, có nhiều ngày không phát sinh bán hàng.",
    use: "Dùng làm mốc so sánh cho những mặt hàng bán ít hoặc không bán đều mỗi ngày.",
    how: "Hệ thống ước tính mỗi lần bán được bao nhiêu và trung bình bao lâu mới có một lần bán. Từ đó tính mức bán trung bình mỗi ngày và điều chỉnh giảm nhẹ để hạn chế dự báo quá cao.",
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
