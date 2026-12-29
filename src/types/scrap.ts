// Types for the F08 lot tracking and scrap management endpoints.
// Dates arrive as ISO strings and Prisma Decimal values arrive as strings.

import type { ShelfCellLocation } from "@/types/shelf";

export type LotStatus = "HEALTHY" | "WARNING" | "UNUSABLE" | "QUARANTINED" | "SCRAPPED";
export type ScrapStatus = "PENDING" | "COMPLETED" | "REJECTED" | "CANCELLED";
export type ScrapSource = "DAMAGED_STOCK" | "SELLABLE_STOCK";
/** LOT_EXPIRED: the whole lot of an expired lot item. DEFECTIVE_UNITS: only the broken units of a sellable lot. SELLABLE_UNITS: N good units of a sellable lot taken off the shelf because they are old. */
export type ScrapScope = "LOT_EXPIRED" | "DEFECTIVE_UNITS" | "SELLABLE_UNITS";

/** Vietnamese labels for the scrap order statuses, so the raw code never reaches the user. */
export const scrapStatusLabel: Record<ScrapStatus, string> = {
  PENDING: "Chờ duyệt",
  COMPLETED: "Đã duyệt",
  REJECTED: "Bị từ chối",
  CANCELLED: "Đã hủy bỏ",
};

/** Safe label for a status coming from the API, which may be unknown to this build. */
export function scrapStatusText(status: string | null | undefined): string {
  if (!status) return "—";
  return scrapStatusLabel[status as ScrapStatus] ?? status;
}

/** Vietnamese labels for the lot statuses, so the raw code never reaches the user. */
export const lotStatusLabel: Record<LotStatus, string> = {
  HEALTHY: "Bình thường",
  WARNING: "Sắp hết hạn",
  UNUSABLE: "Đã hết hạn",
  QUARANTINED: "Đang cách ly",
  SCRAPPED: "Đã hủy",
};

/**
 * Safe label for a lot status that may be unknown to this build, or missing when the order is
 * for a product that has no lot item. DEFECTIVE is the condition of goods that are broken, used
 * when the order covers the broken units of a lot that is still sellable.
 */
export function lotStatusText(status: string | null | undefined): string {
  if (!status || status === "UNRECORDED") return "Chưa ghi nhận";
  if (status === "DEFECTIVE") return "Hàng lỗi";
  return lotStatusLabel[status as LotStatus] ?? status;
}

/**
 * True when the newest scrap order of a lot still blocks a new one. Only a PENDING order does:
 * a rejected or cancelled order is settled, so the lot stays quarantined and any staff member
 * can file a fresh order. The server sends `scrapOrderBlocksNew`; fall back to the status when
 * the field is missing.
 */
export function scrapOrderBlocksNew(
  lot: Pick<ExpiringLot, "scrapOrder" | "scrapOrderBlocksNew">,
): boolean {
  if (typeof lot.scrapOrderBlocksNew === "boolean") return lot.scrapOrderBlocksNew;
  return lot.scrapOrder?.status === "PENDING";
}

export const REJECTION_REASON_CODES = [
  "WRONG_QUANTITY",
  "PHOTO_UNCLEAR",
  "NOT_REMOVED_FROM_SHELF",
  "OTHER",
] as const;
export type RejectionReasonCode = (typeof REJECTION_REASON_CODES)[number];

export const MAX_SCRAP_IMAGES = 10;
export const MAX_SCRAP_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_SCRAP_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * What happens to a lot near its expiry, as the server works it out for every screen. At its handling mark (the SKU's
 * mark, or earlier when the supplier's return window opens earlier) the lot goes back to the supplier if its return
 * terms allow it now; otherwise it is quarantined and waits for the window or for its expiry.
 */
export type ReturnStatus = "ELIGIBLE" | "NOT_YET" | "WINDOW_PASSED" | "CAP_REACHED" | "BELOW_MIN_ORDER" | "NOT_RETURNABLE" | "NOT_STATED";
export type QuarantineState = "NONE" | "PARTIAL" | "FULL";
export type HandlingStage = "BEFORE_MARK" | "AT_MARK" | "EXPIRED";
export type NextAction = "NONE" | "RETURN" | "QUARANTINE" | "WAIT_RETURN" | "WAIT_EXPIRY" | "SCRAP";

export interface LotReturnInfo {
  status: ReturnStatus;
  source: "RECEIPT" | "POLICY" | "NONE";
  supplier: { id: string; name: string } | null;
  /** RECEIPT: the supplier on the lot's receipt; CATALOG: the SKU's supplier in the catalog, for a lot no receipt holds. */
  supplierFrom?: "RECEIPT" | "CATALOG" | null;
  receipt: { id: string; code: string } | null;
  refundPct: number | null;
  minDaysLeft: number | null;
  maxDaysLeft: number | null;
  windowStated: boolean;
  opensOn: string | null;
  deadline: string | null;
  minOrderQty: number | null;
  orderedQty: number | null;
  cap: { maxQty: number; cycle: "DAYS_7" | "DAYS_14" | "MONTH" | "YEAR"; used: number; remaining: number; cycleStart: string } | null;
  returnableQty: number;
}

export interface LotHandling {
  lotItemId: string;
  today: string;
  daysToExpiry: number;
  clearanceDays: number;
  markDays: number;
  markDate: string;
  markBy: "SKU" | "SUPPLIER";
  stage: HandlingStage;
  stock: number;
  /**
   * The units of the lot that are broken: they sit in the damaged bucket, not in the sellable
   * count, so they are the ones that may be scrapped while the rest of the lot stays sellable.
   */
  broken?: number;
  quarantined: number;
  /** Of the quarantined units, those pulled off as defective: they do not go back to the supplier. Absent in old analyses. */
  defective?: number;
  /** Units still on the shelf (stock − quarantined). Absent in old analyses. */
  onShelf?: number;
  /** What return slips already took back from the lot (cancelled slips left out). Absent in old analyses. */
  returned?: LotReturned;
  quarantine: QuarantineState;
  handling: "RETURN" | "QUARANTINE";
  return: LotReturnInfo;
  nextAction: NextAction;
}

export interface LotReturned {
  quantity: number;
  slips: number;
  lastAt: string | null;
}

/** Why units were quarantined: near expiry, or defective (those do not go back to the supplier). */
export type QuarantineReason = "NEAR_EXPIRY" | "DEFECTIVE";

export interface QuarantineEvent {
  id: string;
  quantity: number;
  totalAfter: number;
  note: string | null;
  reason?: QuarantineReason;
  createdAt: string;
  createdBy: { id: string; fullName: string };
}

/** A return slip that took units of the lot back to the supplier. */
export interface LotReturnEvent {
  id: string;
  returnId: string;
  returnCode: string;
  status: string;
  quantity: number;
  supplier: { id: string; name: string } | null;
  createdAt: string;
  createdBy: { id: string; fullName: string };
}

export interface LotVariant {
  id: string;
  sku: string;
  template: { id: string; name: string; imageUrl: string | null };
}

export interface ExpiringLot {
  /** Lot item id: one SKU inside a lot. Scrap orders and quarantine act on this. */
  id: string;
  /** Batch (product_lots) id. The lot number is shared by every SKU in the batch. */
  lotId: string;
  variantId: string;
  lotNumber: string;
  /** The code printed on the label of the goods, like LI-2026-00001. */
  barcode?: string | null;
  expirationDate: string;
  dbStatus: string;
  calculatedStatus: string;
  effectiveStatus: LotStatus;
  daysUntilExpiry: number;
  quarantineQty: number | null;
  /** Of the quarantined units, those pulled off as defective: they do not go back to the supplier. */
  quarantineDefectiveQty?: number | null;
  quarantinedAt: string | null;
  isLockedForAudit?: boolean;
  auditLock?: { auditCode: string; status?: string; auditName: null } | null;
  variant: LotVariant;
  /** Where the lot physically sits, or null when it has no location yet. */
  shelfCell?: ShelfCellLocation | null;
  /** Whole units still sellable in this lot item. */
  onHand: number;
  /** Units already marked damaged. */
  damaged: number;
  /**
   * The broken units no approved scrap order covers yet, so they can still be scrapped. Falls
   * back to `damaged` when the server does not send it.
   */
  damagedAvailable?: number;
  /**
   * The broken units an F07 stock audit counted and no approved scrap order covers yet. The
   * scrap dialog pre-fills only these, so units broken by F08 or a staff quarantine start at 0.
   */
  damagedFromAuditAvailable?: number;
  /** Units waiting for a scrap decision: they left the shelf and are not sellable. */
  held?: number;
  /**
   * The units of the lot that are broken: they sit in the damaged bucket, not in the sellable
   * count, so they are the ones that may be scrapped while the rest of the lot stays sellable.
   */
  brokenQty?: number;
  /**
   * The scrap order already raised for this lot item, in any status. It is the audit trail and
   * the link the staff need, so it always points at the newest order.
   */
  scrapOrder: { id: string; scrapCode: string; status: ScrapStatus; createdBy?: string; secondCounterUserId?: string | null } | null;
  /**
   * True when the newest scrap order still blocks a new one. Only a PENDING order does: a
   * rejected or cancelled order is settled, so any staff member can file a fresh order.
   */
  scrapOrderBlocksNew?: boolean;
  /**
   * The employee the Owner handed this lot over to, or null when nobody was given the lot.
   * A lot with a task is reserved for that employee: only they file the scrap order.
   */
  scrapTask: {
    assignedToUserId: string;
    assignedToUserName: string;
    assignedAt: string | null;
  } | null;
  /** Its handling at the mark: return terms and status, quarantine progress, next step. */
  handling?: LotHandling | null;
}

/** One batch (product_lots row) with only the variant items that matched the filter. */
export interface LotBatch {
  id: string;
  lotNumber: string;
  items: ExpiringLot[];
}

export interface ExpiringLotsSummary {
  healthy: number;
  warning: number;
  unusable: number;
  quarantined: number;
  scrapped: number;
  total: number;
}

export interface ExpiringLotsResponse {
  lots: ExpiringLot[];
  total: number;
  summary: ExpiringLotsSummary;
}

export interface ExpiringBatchesResponse {
  lots: LotBatch[];
  total: number;
  summary: ExpiringLotsSummary;
}

/** One SKU of a product, with the lot items it holds. */
export interface ProductSkuLots {
  id: string;
  sku: string;
  lots: ExpiringLot[];
}

/** One product, with its SKUs and their lots. The tree reads product > SKU > lot. */
export interface ProductLotGroup {
  id: string;
  name: string;
  imageUrl: string | null;
  skus: ProductSkuLots[];
}

/** Where a lot asked for by id sits: the tab (status) and page that hold it. */
export interface LotFocus {
  lotItemId: string;
  found: boolean;
  status?: LotStatus;
  page?: number;
  productId?: string;
  skuId?: string;
}

export interface ExpiringProductsResponse {
  lots: ProductLotGroup[];
  total: number;
  summary: ExpiringLotsSummary;
  /** Present only when the request named a lot with `focus`. */
  focus?: LotFocus;
}

/**
 * EXPIRED: expires today or earlier. AT_MARK: reached its handling mark and is still to be returned or quarantined.
 * UNSELLABLE: not expired yet, but too close to expiry to sell.
 */
export type LotAttentionKind = "EXPIRED" | "AT_MARK" | "UNSELLABLE";
/** NONE: no scrap order yet. PENDING: waiting for the Owner. REDO: the last order was rejected or cancelled. */
export type LotAttentionHandling = "NONE" | "PENDING" | "REDO";

export interface LotAttentionItem {
  lotItemId: string;
  lotId: string;
  lotNumber: string;
  productId: string;
  productName: string;
  variantId: string;
  sku: string;
  expirationDate: string;
  daysUntilExpiry: number;
  kind: LotAttentionKind;
  quantity: number;
  shelfCell: ShelfCellLocation | null;
  handling: LotAttentionHandling;
  scrapOrder: { id: string; scrapCode: string; status: ScrapStatus } | null;
  lotHandling?: LotHandling | null;
}

export interface LotAttentionResponse {
  items: LotAttentionItem[];
  total: number;
  summary: { expired: number; atMark?: number; unsellable: number; awaitingApproval: number; needsAction: number };
}

export interface ScrapUser {
  id: string;
  fullName: string;
  email: string;
}

export interface ScrapOrder {
  id: string;
  scrapCode: string;
  businessId: string;
  variantId: string;
  /** The lot item the scrap is taken from (product_lot_items.id). */
  lotItemId: string | null;
  /**
   * The creator's number. Null for the second counter, who counts blind: only the Owner and the
   * creator see it.
   */
  scrapQty: number | null;
  unitCost: string;
  scrapSource: ScrapSource;
  /** What the order covers: the whole expired lot, or only the broken units of a sellable lot. */
  scrapScope?: ScrapScope;
  /** Whether the units came from the F07 audit-broken pool. Stable after approval. */
  fromAudit?: boolean;
  /**
   * The plain-text reason of the loss. The server writes it from the cause code, so it always
   * matches the cause; staff never state it themselves.
   */
  scrapReason: string;
  status: ScrapStatus;
  totalLossValue: string | null;
  createdBy: string;
  createdAt: string;
  approvedAt: string | null;
  rejectedAt: string | null;
  rejectionReasonCode: RejectionReasonCode | null;
  rejectionNote: string | null;
  cancelledAt: string | null;
  cancelledNote: string | null;
  /** The cause of the loss, as recorded in the disposal dossier. */
  causeCode: ScrapCauseCode | null;
  /**
   * The detail of the loss in the words of the staff: what exactly happened to the goods.
   * Only the causes that mean physical damage carry one.
   */
  causeDetail: string | null;
  /** How the goods are destroyed, as recorded in the disposal dossier. */
  disposalMethod: AnyDisposalMethod | null;
  /** The day the goods were physically destroyed; null until the Owner confirms the disposal. */
  disposalDate?: string | null;
  /**
   * The code of the lot label the staff scanned when the order was raised, like LI-2026-00001.
   * Null for an order raised without a scan.
   */
  scannedBarcode: string | null;
  /**
   * The members of the disposal council, separated by commas. The server writes them when the
   * Owner approves the order: the approver leads the council and the creator writes the minutes.
   */
  witnessNames: string | null;
  /** The provision already set aside for this loss. */
  provisionAmount: string;
  variant: { id: string; sku: string; costPrice: string; template: { name: string } };
  lotItem: {
    id: string;
    expirationDate: string;
    status: LotStatus;
    quarantineQty: number | null;
    lot: { id: string; lotNumber: string };
  } | null;
  createdByUser: ScrapUser | null;
  approvedByUser: ScrapUser | null;
  rejectedByUser: ScrapUser | null;
  cancelledByUser: ScrapUser | null;
  secondCounterUserId?: string | null;
  secondCounterStatus?: "PENDING" | "ACCEPTED" | "DECLINED";
  secondCounterNote?: string | null;
  secondCounterUser?: ScrapUser | null;
  counts?: ScrapOrderCount[];
  /** Only for the Owner: whether the two counts agree. The second counter never receives it. */
  countAgreement?: ScrapCountAgreement | null;
  /**
   * The most either counter may enter: everything the lot still holds (held units included), the
   * same pool the count is checked against on the server. The counts themselves are blind: the
   * second counter never receives the creator's number, and only the Owner sees whether they agree.
   */
  maxCountable?: number | null;
  /**
   * What the second counter is shown about the lot: the sellable units on the shelf, the broken
   * units still waiting in the lot, the broken units an F07 count found and the broken units the
   * order already took off the shelf (all offered as the starting number, like the creator gets).
   * The broken units are not part of the count's ceiling.
   */
  countHint?: { maxSellable: number; damagedPending: number; damagedFromAudit: number; fromAudit?: boolean; defectiveQueued?: number } | null;
  approvedQty?: number | null;
  countSourceChosen?: "CREATOR" | "SECOND_COUNTER" | null;
  /** The settled source of the approved quantity, by name; null when the two counts agreed. */
  approvedByQtySource?: "CREATOR" | "SECOND_COUNTER" | null;
  business?: { industryType: string } | null;
}

export type ScrapCountAgreement = "SINGLE" | "NOT_STARTED" | "PENDING" | "AGREED" | "CONFLICT";
export interface ScrapOrderCount {
  id: string; orderId: string; counterUserId: string; counterUser?: ScrapUser | null;
  countedQty: number; countedDamagedQty: number; note: string | null; submittedAt: string | null;
  createdAt?: string | null; updatedAt?: string | null;
}
export interface ScrapOrderListItem extends ScrapOrder {
  _count: { images: number };
}

export interface ScrapOrdersResponse {
  orders: ScrapOrderListItem[];
  total: number;
}

export interface ScrapImage {
  id: string;
  scrapOrderId: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string;
  uploadedByName: string;
  createdAt: string;
  updatedAt: string;
  /** Signed link that expires after 5 minutes. Null when storage could not sign it. */
  url: string | null;
}

export interface ScrapOrderDetail extends ScrapOrder {
  images: ScrapImage[];
}

export interface ScrapStatistics {
  pendingCount: number;
  completedCount: number;
  rejectedCount: number;
  cancelledCount: number;
  totalLossValue: number;
  bySource: { DAMAGED_STOCK: number; SELLABLE_STOCK: number };
}

/** The task the Owner put on a lot: the employee who files the scrap order. */
export interface ScrapTask {
  assignedToUserId: string;
  assignedToUserName: string;
  assignedAt: string | null;
}

/** The cause of the loss as stated in the disposal dossier. */
export const SCRAP_CAUSE_CODES = ["EXPIRED", "OLD_STOCK", "DAMAGED"] as const;
export type ScrapCauseCode = (typeof SCRAP_CAUSE_CODES)[number];

/**
 * The causes an order may still carry although the shop may no longer pick them. An order raised
 * before a code was replaced keeps the code it was written with.
 */
export const LEGACY_SCRAP_CAUSE_CODES = ["DAMAGED_TRANSIT", "QUALITY_FAIL"] as const;
export type LegacyScrapCauseCode = (typeof LEGACY_SCRAP_CAUSE_CODES)[number];

/** Every cause an order may carry, the pickable ones and the ones that were taken off the list. */
export type AnyScrapCauseCode = ScrapCauseCode | LegacyScrapCauseCode;

/**
 * How the goods are destroyed. These are the methods the shop may pick.
 *
 * The list follows Điều 4 Thông tư 173/2013/TT-BTC: hủy đốt, hủy chôn, biện pháp cơ học và
 * hình thức khác theo quy định pháp luật (vứt rác).
 */
export const DISPOSAL_METHODS = [
  "INCINERATION",
  "BURIAL",
  "LANDFILL",
  "MECHANICAL",
] as const;
export type DisposalMethod = (typeof DISPOSAL_METHODS)[number];

/**
 * The methods an order may still carry although the shop may no longer pick them. An order raised
 * before a method was taken off the list keeps the method it was written with.
 */
export const LEGACY_DISPOSAL_METHODS = ["CHEMICAL", "CONTRACTOR"] as const;
export type LegacyDisposalMethod = (typeof LEGACY_DISPOSAL_METHODS)[number];

/** Every method an order may carry, the pickable ones and the ones that were taken off the list. */
export type AnyDisposalMethod = DisposalMethod | LegacyDisposalMethod;

export const scrapCauseCodeLabel: Record<AnyScrapCauseCode, string> = {
  EXPIRED: "Hết hạn sử dụng",
  OLD_STOCK: "Tồn kho lâu ngày",
  DAMAGED: "Hư hỏng",
  QUALITY_FAIL: "Không đạt chất lượng",
  DAMAGED_TRANSIT: "Hư hỏng trong vận chuyển",
};

export const disposalMethodLabel: Record<AnyDisposalMethod, string> = {
  INCINERATION: "Đốt cháy",
  BURIAL: "Chôn lấp",
  LANDFILL: "Vứt rác",
  MECHANICAL: "Biện pháp cơ học",
  CHEMICAL: "Sử dụng hóa chất",
  CONTRACTOR: "Thuê đơn vị tiêu hủy",
};

/**
 * The label of the method an order carries. An order raised before a method was taken off the
 * list keeps the method it was written with, so the raw code is shown instead of nothing.
 */
export function disposalMethodText(method: string | null | undefined): string {
  if (!method) return "Chưa ghi nhận";
  return disposalMethodLabel[method as AnyDisposalMethod] ?? method;
}

/** One row of the bảng kê xuất nhập tồn the tax dossier must carry. */
export interface DossierLedgerLine {
  date: string;
  transactionType: string;
  quantity: number;
  unitCost: number;
  totalValue: number;
  note: string;
}

/** The dossier as the backend assembles it. */
export interface DisposalDossierReport {
  scrapCode: string;
  businessName: string;
  businessAddress: string | null;
  step1_council: { leader: string; accountant: string | null; supervisor: string | null; createdDate: string | null };
  step2_inspection: {
    productName: string;
    sku: string;
    lotNumber: string | null;
    expiryDate: string | null;
    quantity: number;
    unitCost: number;
    totalValue: number;
    /** The condition of the goods (the lot status). The cause of the loss is stated in step 3. */
    condition: string;
    createdDate: string | null;
  };
  step3_decision: {
    causeCode: ScrapCauseCode | null;
    /** The detail of the loss in the words of the staff. Null when the cause does not need one. */
    causeDetail: string | null;
    disposalMethod: AnyDisposalMethod | null;
    approvedBy: string | null;
    approvedDate: string | null;
    witnesses: string[];
  };
  step4_execution: { status: string };
  step5_disposal: { actualDate: string | null; confirmedBy: string | null };
  step6_archive_bangke: { bangKeXuatNhapTon: DossierLedgerLine[] };
  tax_fields: {
    /** The tax code of the business that owns the order. Null when it was never recorded. */
    businessTaxCode: string | null;
    /** Only the Owner sees it (F10). */
    totalLossValue?: number;
  };
}

export interface ApproveScrapResult {
  scrapOrder: ScrapOrder;
  inventoryReduced: number;
  lossAmount: number;
  lotScrapped: boolean;
  ledgerCreated: boolean;
}
