import type { LotHandling, LotReturnInfo, NextAction, ReturnStatus } from "@/types/scrap";

/**
 * Words for a lot's handling at its near-expiry mark, shared by the lot list, the staff's list, the alerts, the return
 * slip and the lot simulation, so every screen says the same thing about the same lot.
 */

const number = (value: number) => value.toLocaleString("vi-VN");

/** "2026-12-22" → "22/12/2026". */
export function dayText(value: string | null | undefined): string {
  if (!value) return "—";
  const [year, month, day] = value.slice(0, 10).split("-");
  return year && month && day ? `${day}/${month}/${year}` : value;
}

const CYCLE: Record<"DAYS_7" | "DAYS_14" | "MONTH" | "YEAR", string> = { DAYS_7: "7 ngày", DAYS_14: "14 ngày", MONTH: "tháng", YEAR: "năm" };

export type Tone = "good" | "warn" | "bad" | "muted";

export const RETURN_STATUS: Record<ReturnStatus, { label: string; tone: Tone }> = {
  ELIGIBLE: { label: "Đủ điều kiện trả NCC", tone: "good" },
  NOT_YET: { label: "Chưa tới khoảng được trả", tone: "warn" },
  WINDOW_PASSED: { label: "Đã quá hạn trả NCC", tone: "bad" },
  CAP_REACHED: { label: "Hết hạn mức trả trong kỳ", tone: "bad" },
  BELOW_MIN_ORDER: { label: "Không đủ ĐK trả: đặt dưới mức tối thiểu", tone: "bad" },
  NOT_RETURNABLE: { label: "NCC không nhận trả", tone: "muted" },
  NOT_STATED: { label: "Chưa khai chính sách đổi trả", tone: "muted" },
};

export const NEXT_ACTION: Record<NextAction, string> = {
  NONE: "Chưa cần xử lý",
  RETURN: "Tạo phiếu trả nhà cung cấp",
  QUARANTINE: "Cách ly lô khỏi kệ bán",
  WAIT_RETURN: "Đã cách ly, chờ tới khoảng được trả NCC",
  WAIT_EXPIRY: "Đã cách ly, chờ hết hạn để lập phiếu hủy",
  SCRAP: "Đã hết hạn: lập phiếu hủy hàng",
};

/** Where the owner states the supplier's return policy: the supplier list, opened on that supplier and marked. */
export const supplierPolicyLink = (supplierId: string | null | undefined) =>
  supplierId ? `/purchases/suppliers?focus=${encodeURIComponent(supplierId)}` : "/purchases/suppliers";

/** "Nhà cung cấp: NCC A" · "… (NCC ưu tiên của SKU, lô không có phiếu nhập)" · "Chưa rõ nhà cung cấp …". */
export function supplierLine(info: Pick<LotReturnInfo, "supplier" | "supplierFrom">): string {
  if (!info.supplier) return "Chưa rõ nhà cung cấp: lô không có phiếu nhập và SKU chưa gán nhà cung cấp ưu tiên";
  return `Nhà cung cấp: ${info.supplier.name}${info.supplierFrom === "CATALOG" ? " (NCC ưu tiên của SKU, lô không có phiếu nhập)" : ""}`;
}

/** "Nhận trả khi còn 14–30 ngày (22/11 – 08/12/2026), hoàn 50% giá vốn". */
export function returnTermsLine(info: LotReturnInfo): string {
  switch (info.status) {
    case "NOT_STATED": return info.supplier ? `${info.supplier.name} chưa có chính sách đổi trả cận date cho sản phẩm này.` : "Chưa khai chính sách đổi trả cận date cho lô này.";
    case "NOT_RETURNABLE": return "Nhà cung cấp không nhận trả hàng cận date.";
    case "BELOW_MIN_ORDER":
      return `Đơn đặt ${info.orderedQty != null ? number(info.orderedQty) : "?"} dưới mức tối thiểu ${info.minOrderQty != null ? number(info.minOrderQty) : "?"} của chính sách NCC, lô không được trả.`;
    default: break;
  }
  const window = info.minDaysLeft != null && info.maxDaysLeft != null
    ? `khi lô còn ${number(info.minDaysLeft)}–${number(info.maxDaysLeft)} ngày${info.windowStated ? "" : " (mặc định từ mốc xử lý tới hạn dùng)"}`
    : "";
  const dates = info.opensOn && info.deadline ? ` · từ ${dayText(info.opensOn)} đến hết ${dayText(info.deadline)}` : "";
  const refund = info.refundPct != null ? `, hoàn ${number(info.refundPct)}% giá vốn` : "";
  return `Nhận trả ${window}${refund}${dates}.`;
}

/** "Hạn mức 100/tháng · đã trả 40 · còn 60". */
export function capLine(info: LotReturnInfo): string | null {
  if (!info.cap) return null;
  return `Hạn mức trả ${number(info.cap.maxQty)}/${CYCLE[info.cap.cycle]} (từ ${dayText(info.cap.cycleStart)}) · đã trả ${number(info.cap.used)} · còn ${number(info.cap.remaining)}`;
}

/** "Đã cách ly 20/30" · "Đã cách ly hết 30" · "Chưa cách ly", with the defective part when there is one. */
export function quarantineLine(handling: Pick<LotHandling, "quarantine" | "quarantined" | "stock"> & Partial<Pick<LotHandling, "defective">>): string {
  const defective = handling.defective ? ` (${number(handling.defective)} hàng lỗi)` : "";
  if (handling.quarantine === "FULL") return `Đã cách ly hết ${number(handling.stock)}${defective}`;
  if (handling.quarantine === "PARTIAL") return `Đã cách ly ${number(handling.quarantined)}/${number(handling.stock)}${defective}, còn ${number(handling.stock - handling.quarantined)} trên kệ`;
  return "Chưa cách ly";
}

/** "Trong đó 4 hàng lỗi" when some quarantined units are defective; null otherwise. */
export function defectiveLine(handling: Pick<LotHandling, "defective">): string | null {
  return handling.defective ? `trong đó ${number(handling.defective)} hàng lỗi (không trả NCC)` : null;
}

/**
 * "Đã trả NCC 18 (2 phiếu, gần nhất 08/12/2026) · còn lại 12" when part of the lot already went back; null when nothing
 * did. The remaining stock is what can still go back, or be quarantined.
 */
export function returnedLine(handling: Pick<LotHandling, "returned" | "stock">): string | null {
  const returned = handling.returned;
  if (!returned || returned.quantity <= 0) return null;
  const last = returned.lastAt ? `, gần nhất ${dayText(returned.lastAt.slice(0, 10))}` : "";
  return `Đã trả NCC ${number(returned.quantity)} (${number(returned.slips)} phiếu${last}) · còn lại ${number(handling.stock)}`;
}

/** The lot's counts at its mark, in one place: what went back, what is off the shelf, what is left and can still go back. */
export function handlingCounts(handling: LotHandling) {
  const quarantined = Math.min(handling.quarantined, handling.stock);
  const defective = Math.min(handling.defective ?? 0, quarantined);
  return {
    returned: handling.returned?.quantity ?? 0,
    slips: handling.returned?.slips ?? 0,
    stock: handling.stock,
    quarantined,
    defective,
    onShelf: Math.max(0, handling.stock - quarantined),
    returnable: handling.return.status === "ELIGIBLE" ? handling.return.returnableQty : 0,
  };
}

/**
 * The supplier's terms in a few words: "Hoa Lan nhận trả 50% · hạn chót 07/12/2026" · "Hoa Lan nhận trả từ 10/12/2026" ·
 * "Hoa Lan: đã quá hạn trả NCC".
 */
export function termsBrief(info: LotReturnInfo): string {
  const who = info.supplier?.name ?? "NCC chưa rõ";
  const refund = info.refundPct != null ? ` ${number(info.refundPct)}%` : "";
  switch (info.status) {
    case "ELIGIBLE": return `${who} nhận trả${refund}${info.deadline ? ` · hạn chót ${dayText(info.deadline)}` : ""}`;
    case "NOT_YET": return `${who} nhận trả${refund}${info.opensOn ? ` từ ${dayText(info.opensOn)}` : " sau"}`;
    default: return `${who}: ${RETURN_STATUS[info.status].label.toLowerCase()}`;
  }
}

/** "Đã trả NCC 50 · đã cách ly 5 (2 lỗi) · còn 15 trên kệ · trả được thêm 18" — only the parts that apply. */
export function progressBrief(handling: LotHandling): string {
  const c = handlingCounts(handling);
  return [
    c.returned > 0 ? `Đã trả NCC ${number(c.returned)}` : null,
    c.quarantined > 0 ? `đã cách ly ${number(c.quarantined)}${c.defective ? ` (${number(c.defective)} lỗi)` : ""}` : null,
    `còn ${number(c.onShelf)} trên kệ`,
    handling.stage !== "EXPIRED" && c.returnable > 0 ? `trả được thêm ${number(c.returnable)}` : null,
  ].filter(Boolean).join(" · ").replace(/^./, (first) => first.toUpperCase());
}

/** "Mốc xử lý 08/12/2026 (30 ngày trước hạn, theo NCC)". */
export function markLine(handling: Pick<LotHandling, "markDate" | "markDays" | "markBy" | "clearanceDays">): string {
  const by = handling.markBy === "SUPPLIER"
    ? `sớm hơn mốc của SKU (${number(handling.clearanceDays)} ngày) để kịp trả NCC`
    : "theo mốc cận date của SKU";
  return `Mốc xử lý ${dayText(handling.markDate)} (${number(handling.markDays)} ngày trước hạn, ${by})`;
}

/** Whether a return slip can be made for the lot now. */
export const canReturnNow = (handling: LotHandling | null | undefined) =>
  Boolean(handling && handling.return.status === "ELIGIBLE" && handling.return.returnableQty > 0 && handling.stage !== "EXPIRED");

/**
 * Whether staff can still quarantine some of the lot: units still on the shelf, or, when the lot can still go back to
 * the supplier (now or once the window opens), quarantined units to mark as defective so they are kept out of the
 * return. A lot can be quarantined at any time, even one that can go back.
 */
export const canQuarantine = (handling: LotHandling | null | undefined) =>
  Boolean(handling && handling.stock > 0 && (
    handling.quarantine !== "FULL" ||
    ((handling.defective ?? 0) < handling.stock && (handling.return.status === "ELIGIBLE" || handling.return.status === "NOT_YET"))
  ));

/** The quarantine button: "Cách ly", "Cách ly thêm", or "Ghi nhận hàng lỗi" once nothing is left on the shelf. */
export function quarantineButtonText(handling: Pick<LotHandling, "quarantine"> | null | undefined, first = "Cách ly"): string {
  if (handling?.quarantine === "FULL") return "Ghi nhận hàng lỗi";
  return handling?.quarantine === "PARTIAL" ? "Cách ly thêm" : first;
}

export const vendorReturnLink = (lotItemId: string) => `/purchases/returns?lotItemId=${encodeURIComponent(lotItemId)}`;
