import { canQuarantine, canReturnNow, dayText, NEXT_ACTION, quarantineLine, RETURN_STATUS, vendorReturnLink } from "@/lib/lot-handling-text";
import type { LotAttentionItem, LotAttentionResponse } from "@/types/scrap";

export function kindLabel(item: LotAttentionItem): string {
  if (item.kind === "EXPIRED") return "Đã hết hạn";
  if (item.kind === "AT_MARK") return "Đến mốc cận date";
  return "Không thể bán";
}

/** How far the lot is from its expiry date, in words. */
export function expiryText(item: LotAttentionItem): string {
  if (item.kind === "AT_MARK") {
    const mark = item.lotHandling ? ` (mốc xử lý ${dayText(item.lotHandling.markDate)})` : "";
    return `Còn ${item.daysUntilExpiry} ngày đến hạn${mark}`;
  }
  if (item.kind === "UNSELLABLE") return `Còn ${item.daysUntilExpiry} ngày đến hạn, không còn được bán`;
  if (item.daysUntilExpiry === 0) return "Hết hạn hôm nay";
  return `Quá hạn ${Math.abs(item.daysUntilExpiry)} ngày`;
}

/** Where the lot is in its handling: the scrap order for an expired lot; the return and the quarantine for a lot at its mark. */
export function handlingLabel(item: LotAttentionItem): string {
  if (item.kind === "AT_MARK" && item.lotHandling) {
    return item.lotHandling.quarantine === "NONE" ? RETURN_STATUS[item.lotHandling.return.status].label : quarantineLine(item.lotHandling);
  }
  if (item.handling === "PENDING") return "Đã lập phiếu hủy, chờ duyệt";
  if (item.handling === "REDO") return "Phiếu hủy trước không được duyệt";
  return "Chưa lập phiếu hủy";
}

/** What the staff should do next with this lot. */
export function nextStep(item: LotAttentionItem): string {
  if (item.kind === "AT_MARK" && item.lotHandling) {
    const handling = item.lotHandling;
    if (handling.nextAction === "RETURN") {
      const deadline = handling.return.deadline ? ` trước hết ngày ${dayText(handling.return.deadline)}` : "";
      const rest = (handling.returned?.quantity ?? 0) > 0 ? " cho phần còn lại" : "";
      return `Tạo phiếu trả nhà cung cấp${rest}${deadline} (trả được ${handling.return.returnableQty.toLocaleString("vi-VN")} đơn vị); hàng lỗi hoặc chưa trả ngay thì cách ly`;
    }
    if (handling.nextAction === "QUARANTINE") {
      const left = handling.stock - handling.quarantined;
      const later = handling.return.status === "NOT_YET" && handling.return.opensOn ? `, rồi trả NCC từ ngày ${dayText(handling.return.opensOn)}` : "";
      return `Cách ly ${left.toLocaleString("vi-VN")} đơn vị còn trên kệ${later}`;
    }
    return NEXT_ACTION[handling.nextAction];
  }
  if (item.handling === "PENDING") return "Đã lập phiếu hủy, chờ chủ cửa hàng duyệt";
  if (item.handling === "REDO") return "Kiểm tra lại lô hàng và lập phiếu hủy mới";
  return item.kind === "UNSELLABLE" ? "Ngừng bán, kiểm tra và xử lý lô hàng" : "Ngừng bán, kiểm tra và lập phiếu hủy";
}

/** The one-line headline above the list. */
export function summaryText(summary: LotAttentionResponse["summary"]): string {
  const atMark = summary.atMark ?? 0;
  if (summary.expired + summary.unsellable + atMark === 0) return "Không có lô hàng nào đã hết hạn hoặc đến mốc cận date cần xử lý.";
  const parts: string[] = [];
  if (summary.expired > 0) parts.push(`${summary.expired} lô đã hết hạn còn tồn`);
  if (atMark > 0) parts.push(`${atMark} lô đến mốc cận date cần trả NCC hoặc cách ly`);
  if (summary.unsellable > 0) parts.push(`${summary.unsellable} lô không còn được bán`);
  let text = `Có ${parts.join(", ")}.`;
  if (summary.awaitingApproval > 0) text += ` ${summary.awaitingApproval} lô đã lập phiếu hủy, đang chờ chủ cửa hàng duyệt.`;
  return text;
}

/** Where "Xem lô hàng" leads: the lot list opened on this lot item. */
export const lotLink = (item: LotAttentionItem) => `/inventory/lots?focus=${encodeURIComponent(item.lotItemId)}`;

/** The return slip for the lot, when it can go back to the supplier now. */
export const returnLink = (item: LotAttentionItem) => (item.kind !== "EXPIRED" && canReturnNow(item.lotHandling) ? vendorReturnLink(item.lotItemId) : null);

/** Whether the staff should be offered to quarantine the lot from here. */
export const offersQuarantine = (item: LotAttentionItem) => item.kind !== "EXPIRED" && item.handling !== "PENDING" && canQuarantine(item.lotHandling);
