import type { ForecastHealthItem } from "@/services/admin.service";

const pct = (value: number | null) => (value === null ? "—" : `${Math.round(Math.abs(value) * 100)}%`);

export const LEVEL_LABELS: Record<ForecastHealthItem["level"], string> = {
  INSUFFICIENT: "Chưa đủ dữ liệu", OK: "Ổn", WATCH: "Cần theo dõi", RETRAIN: "Nên huấn luyện lại",
};

/** What the numbers of one shop say, in a sentence an admin can act on. */
export function healthSummary(item: ForecastHealthItem): string {
  const lean = item.bias === null || Math.abs(item.bias) < 0.05 ? "không lệch hẳn về phía nào" : item.bias > 0 ? "thường cao hơn thực bán" : "thường thấp hơn thực bán";
  const raw = item.rawError !== null && item.error !== null && Math.round(item.rawError * 100) > Math.round(item.error * 100) ? ` (nếu chưa điều chỉnh: ${pct(item.rawError)})` : "";
  const share = item.largeShare === null ? "" : `, ${pct(item.largeShare)} sản phẩm còn lệch nhiều`;
  const chance = item.chanceError == null ? "" : ` Với lượng bán này, riêng dao động ngẫu nhiên đã cho sai số khoảng ${pct(item.chanceError)}.`;
  return `Sai số ${pct(item.error)}${raw}, ${lean}${share}.${chance} Đã điều chỉnh ${item.corrected} sản phẩm; đo trên ${item.variants} sản phẩm, ${item.windows} tuần.`;
}

export function recommendationText(recommendation: ForecastHealthItem["recommendation"]): string {
  switch (recommendation) {
    case "RETRAIN": return "Dự báo vẫn lệch nhiều dù đã điều chỉnh và sai số đi nhiều hướng khác nhau: nên lên kế hoạch huấn luyện lại mô hình.";
    case "RETRAIN_AFTER_CORRECTION": return "Hầu hết sản phẩm lệch cùng một chiều nên hệ số điều chỉnh còn bù được dần; nếu lần đo sau vẫn lệch, hãy lên kế hoạch huấn luyện lại mô hình.";
    case "WATCH": return "Theo dõi thêm vài tuần, chưa cần huấn luyện lại.";
    default: return "";
  }
}
