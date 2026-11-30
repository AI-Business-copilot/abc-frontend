import type { InsightGroup, InsightSeverity, InsightStatus, InsightType } from "@/api/ai-insights";

export const SEVERITY_LABELS: Record<InsightSeverity, string> = { CRITICAL: "Khẩn cấp", HIGH: "Cao", MEDIUM: "Trung bình", LOW: "Thấp" };
export const SEVERITY_ORDER: InsightSeverity[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];

export const STATUS_LABELS: Record<InsightStatus, string> = {
  OPEN: "Chưa xem",
  ACKNOWLEDGED: "Đang xử lý",
  DISMISSED: "Đang nhắc lại sau",
  RESOLVED: "Đã ổn",
};

export const TYPE_LABELS: Record<InsightType, string> = {
  STOCKOUT_RISK: "Dự kiến hết hàng",
  LOW_STOCK: "Sắp hết hàng",
  SLOW_MOVING: "Bán chậm",
  DECLINING_SALES: "Số lượng bán giảm",
  OVERSTOCK: "Tồn kho dư",
  EXPIRATION_RISK: "Nguy cơ hết hạn",
};

export const GROUP_ORDER: InsightGroup[] = ["out_of_stock", "expiry", "excess", "declining"];

export const GROUP_INFO: Record<InsightGroup, { title: string; question: string; valueLabel: string; valueNote: string; empty: string }> = {
  out_of_stock: {
    title: "Sắp hết hàng",
    question: "Mặt hàng nào sắp hết?",
    valueLabel: "Doanh thu có thể bỏ lỡ",
    valueNote: "Ước tính nếu hàng hết trước khi hàng mới về; không phải tiền đã mất.",
    empty: "Chưa có mặt hàng nào sắp hết.",
  },
  expiry: {
    title: "Sắp hết hạn",
    question: "Lô nào có thể không bán kịp?",
    valueLabel: "Giá vốn hàng có nguy cơ",
    valueNote: "Tính theo giá vốn đang lưu; không phải khoản lỗ đã xảy ra.",
    empty: "Chưa có lô hàng nào cần chú ý.",
  },
  excess: {
    title: "Tồn dư & bán chậm",
    question: "Hàng nào đang chiếm vốn?",
    valueLabel: "Giá vốn hàng ước tính dư",
    valueNote: "Tính theo giá vốn đang lưu; không phải khoản lỗ đã xảy ra.",
    empty: "Chưa có mặt hàng nào đọng vốn.",
  },
  declining: {
    title: "Doanh số giảm",
    question: "Mặt hàng nào bán yếu đi?",
    valueLabel: "Số mặt hàng đang giảm",
    valueNote: "So sánh số lượng bán kỳ gần nhất với kỳ liền trước.",
    empty: "Chưa có mặt hàng nào bán giảm.",
  },
};

export const GROUP_OF_TYPE: Record<InsightType, InsightGroup> = {
  STOCKOUT_RISK: "out_of_stock",
  LOW_STOCK: "out_of_stock",
  EXPIRATION_RISK: "expiry",
  OVERSTOCK: "excess",
  SLOW_MOVING: "excess",
  DECLINING_SALES: "declining",
};

export const ACTION_LABELS: Record<string, string> = {
  REORDER: "Kiểm tra tồn và cân nhắc nhập thêm",
  REORDER_NOW: "Kiểm tra tồn và cân nhắc đặt hàng sớm",
  EXPEDITE_PO: "Kiểm tra đơn hàng đang đặt và ngày giao",
  CLEARANCE: "Cân nhắc giảm giá",
  INVESTIGATE: "Kiểm tra nguyên nhân",
  STOP_REORDER: "Cân nhắc tạm dừng nhập thêm",
  PREPARE_SCRAP: "Kiểm tra và chuẩn bị xử lý hàng",
  PROMOTE: "Cân nhắc khuyến mãi",
};

export const METRIC_LABELS: Record<string, string> = {
  stockAvailable: "Tồn có thể bán",
  avgDaily30: "Bán trung bình/ngày (30 ngày)",
  dailyRate: "Nhu cầu dự kiến/ngày",
  leadTimeDays: "Thời gian nhập hàng (ngày)",
  safetyStockQty: "Tồn an toàn",
  reorderPoint: "Mức tồn cần đặt thêm",
  shortfallToReorderPoint: "Còn thiếu so với mức cần đặt",
  daysOfCover: "Số ngày tồn đủ bán",
  sold30: "Đã bán 30 ngày",
  sold60: "Đã bán 60 ngày",
  costPrice: "Giá vốn",
  daysWithoutSale: "Số ngày chưa bán",
  neverSold: "Chưa từng bán",
  ageDays: "Tuổi sản phẩm (ngày)",
  periodDays: "Độ dài mỗi kỳ (ngày)",
  recentUnits: "Số lượng kỳ gần nhất",
  previousUnits: "Số lượng kỳ trước",
  dropPct: "Mức giảm (%)",
  thresholdDays: "Ngưỡng cảnh báo (ngày)",
  targetDays: "Mức tồn mục tiêu (ngày)",
  excessQty: "Số lượng dư",
  lotNumber: "Số lô",
  expirationDate: "Hạn sử dụng",
  daysToExpiry: "Số ngày còn lại",
  lotQuantity: "Số lượng trong lô",
  alertDaysBefore: "Cảnh báo trước (ngày)",
  projectedSellableQty: "Dự kiến bán được trước hạn",
  atRiskQty: "Số lượng có nguy cơ",
  lotStatus: "Trạng thái lô",
  possibleStockoutBias: "Từng hết hàng gần đây",
  rateSource: "Nguồn tốc độ bán",
  stockoutInDays: "Dự kiến hết hàng sau (ngày)",
  stockoutDate: "Ngày có thể hết hàng",
  restockInDays: "Hàng bổ sung về sau (ngày)",
  restockSource: "Căn cứ ngày hàng về",
  gapDays: "Số ngày có thể thiếu hàng",
  slackDays: "Chênh lệch so với ngày hàng về (ngày)",
  onOrderQty: "Đang đặt, chưa về",
  lostUnits: "Số lượng có thể bỏ lỡ",
};

export const BUCKET_LABELS: Record<string, string> = {
  "0-30": "Đủ bán 0–30 ngày",
  "31-60": "31–60 ngày",
  "61-90": "61–90 ngày",
  ">90": "Trên 90 ngày",
  "no-sales": "Chưa có tốc độ bán",
};
