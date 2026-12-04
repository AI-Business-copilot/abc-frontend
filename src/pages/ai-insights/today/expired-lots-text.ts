import type { LotAttentionItem, LotAttentionResponse } from "@/types/scrap";

export function kindLabel(item: LotAttentionItem): string {
  return item.kind === "EXPIRED" ? "Đã hết hạn" : "Không thể bán";
}

/** How far the lot is from its expiry date, in words. */
export function expiryText(item: LotAttentionItem): string {
  if (item.kind === "UNSELLABLE") return `Còn ${item.daysUntilExpiry} ngày đến hạn, không còn được bán`;
  if (item.daysUntilExpiry === 0) return "Hết hạn hôm nay";
  return `Quá hạn ${Math.abs(item.daysUntilExpiry)} ngày`;
}

export function handlingLabel(item: LotAttentionItem): string {
  if (item.handling === "PENDING") return "Đã lập phiếu hủy, chờ duyệt";
  if (item.handling === "REDO") return "Phiếu hủy trước không được duyệt";
  return "Chưa lập phiếu hủy";
}

/** What the staff should do next with this lot. */
export function nextStep(item: LotAttentionItem): string {
  if (item.handling === "PENDING") return "Đã lập phiếu hủy, chờ chủ cửa hàng duyệt";
  if (item.handling === "REDO") return "Kiểm tra lại lô hàng và lập phiếu hủy mới";
  return item.kind === "UNSELLABLE" ? "Ngừng bán, kiểm tra và xử lý lô hàng" : "Ngừng bán, kiểm tra và lập phiếu hủy";
}

/** The one-line headline above the list. */
export function summaryText(summary: LotAttentionResponse["summary"]): string {
  if (summary.expired + summary.unsellable === 0) return "Không có lô hàng nào đã hết hạn còn tồn trong kho.";
  const parts = [`Có ${summary.expired} lô đã hết hạn`];
  if (summary.unsellable > 0) parts.push(`${summary.unsellable} lô không còn được bán`);
  let text = `${parts.join(" và ")} còn tồn trong kho.`;
  if (summary.awaitingApproval > 0) text += ` ${summary.awaitingApproval} lô đã lập phiếu hủy, đang chờ chủ cửa hàng duyệt.`;
  return text;
}

/** Where "Xem lô hàng" leads: the lot list opened on this lot item. */
export const lotLink = (item: LotAttentionItem) => `/inventory/lots?focus=${encodeURIComponent(item.lotItemId)}`;
